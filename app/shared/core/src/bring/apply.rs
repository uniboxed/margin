//! A plan into the library ([`bring`]), and back out ([`take_out`]): a state in, a new state and the run's record out. The
//! look ahead ([`super::look`]) runs the same code, so what it says is what comes.
//!
//! What's there is never changed, moved or deleted: new spaces go after the person's own, favorites and closed tabs take
//! free places only. The one exception is Margin's own first space while nobody has touched it: it goes as the first ones
//! come ([`untouched`]).

use std::collections::{BTreeMap, HashMap, HashSet};
use std::rc::Rc;

use serde_json::{Map, Value, json};

use super::plan::{Closed, Left, LeftWhy, Link, Plan, PlanRule, PlanSpace, Row, digest};
use super::record::{Counts, Made, Run, Went, brought, run_id, runs};
use crate::browsers;
use crate::library::js;
use crate::library::model::kept::ARCHIVE_CAP;
use crate::library::model::links::{AIR_TRAFFIC_CAP, normalize_pattern};
use crate::library::model::{FAVORITES_CAP, favorites, settle_bindings};
use crate::library::state::{
    ArchiveEntry, Favorite, Folder, Item, LibState, LibTarget, Pin, Rule, Space, Split, Str, background_of, folder_icon,
};
use crate::library::values::{self, Change};
use crate::session::first_run::FIRST_SPACE;

/// The folder a space's other bookmarks go in.
pub const OTHER_BOOKMARKS: &str = "Other Bookmarks";
/// An id's length, at most, in UTF-16 units (the store's).
const ID_MAX: usize = 256;

/// What the person wants of a plan.
#[derive(Clone, Debug, PartialEq)]
pub struct Choice {
    /// The spaces, by their keys in the plan; None: all.
    pub spaces: Option<Vec<String>>,
    pub favorites: bool,
    /// The tabs open there, into the Archive.
    pub archive: bool,
    pub rules: bool,
    /// The bookmarks that aren't in the bar.
    pub other: bool,
    /// The browser everything of this run opens in: its id.
    pub opens_in: String,
    /// What was brought before and removed since comes back too.
    pub again: bool,
    /// The run this one stands in for (Choose…): what isn't wanted any more is taken out in the same save, what is stays as
    /// it is.
    pub instead: Option<String>,
    /// The run this adds to (Bring Them Too).
    pub into: Option<String>,
}

impl Choice {
    /// Everything but the other bookmarks.
    pub fn all(opens_in: &str) -> Choice {
        Choice {
            spaces: None,
            favorites: true,
            archive: true,
            rules: true,
            other: false,
            opens_in: opens_in.to_owned(),
            again: false,
            instead: None,
            into: None,
        }
    }

    /// The other bookmarks of a run's spaces, into that run.
    pub fn more(id: &str, run: &Run) -> Choice {
        Choice {
            favorites: false,
            archive: false,
            rules: false,
            other: true,
            into: Some(id.to_owned()),
            ..Choice::all(&run.opens_in)
        }
    }

    /// As the page says it (`take`): `{ spaces?: [keys], favorites?, archive?, rules?, other?, again? }`, what it doesn't
    /// name as [`Choice::all`] has it.
    pub fn from_json(take: &Value, opens_in: &str) -> Choice {
        let all = Choice::all(opens_in);
        let on = |key: &str, or: bool| take.get(key).and_then(Value::as_bool).unwrap_or(or);
        let keys = take.get("spaces").and_then(Value::as_array);
        Choice {
            spaces: keys.map(|l| l.iter().filter_map(|k| k.as_str().map(str::to_owned)).collect()),
            favorites: on("favorites", all.favorites),
            archive: on("archive", all.archive),
            rules: on("rules", all.rules),
            other: on("other", all.other),
            again: on("again", all.again),
            ..all
        }
    }
}

/// What a run needs from outside.
#[derive(Clone, Copy, Debug)]
pub struct Env<'a> {
    pub now: f64,
    /// A few random letters and digits: the run's id ends with them.
    pub letters: &'a str,
    /// Favorites are shown per profile (`settings.favoritesScope`).
    pub per_profile: bool,
    /// A person who already had a library keeps their own first space.
    pub keep_personal: bool,
}

/// A run worked out: nothing is written yet.
#[derive(Clone, Debug)]
pub struct Done {
    pub state: LibState,
    /// The records this changes: the run's, and the one it stands in for. None: there was nothing new to bring.
    pub records: Vec<(String, Run)>,
    pub id: String,
    pub run: Run,
    /// Only what's new with this run (a run added to has more).
    pub new: Counts,
    /// Links the plan has in other bookmarks that didn't come.
    pub other: usize,
}

/// A run as the page hears of it.
#[derive(Clone, Debug, PartialEq)]
pub struct Here {
    /// The run's id; empty: nothing new, so no run.
    pub run: String,
    pub app: String,
    pub counts: Counts,
    /// The spaces it made that are there.
    pub spaces: Vec<String>,
    pub opens_in: String,
    /// The profile each space still waits for, by the space's id (the profile's folder's name).
    pub waits: BTreeMap<String, String>,
    pub left: Left,
    /// Links in other bookmarks that stayed there.
    pub other: usize,
    /// The library has no space but this run's: the app's own "new tabs open in" follows `opens_in` (the caller's to set, it's
    /// kept outside the library).
    pub alone: bool,
}

impl Here {
    /// Of a run as it's in the library now.
    pub(crate) fn of(id: &str, run: &Run, s: &LibState) -> Here {
        let made = run.made.still_in(s);
        let alone = !made.spaces.is_empty() && made.spaces.len() == s.spaces.len();
        Here {
            run: id.to_owned(),
            app: run.app.clone(),
            counts: made.counts(),
            waits: run.waiting().into_iter().filter(|(space, _)| made.spaces.contains(space)).collect(),
            spaces: made.spaces,
            opens_in: run.opens_in.clone(),
            left: run.left.clone(),
            other: run.other,
            alone,
        }
    }

    pub fn to_json(&self) -> Value {
        json!({
            "run": self.run, "from": self.app, "counts": self.counts.to_json(), "left": left_json(&self.left),
            "spaces": self.spaces, "opensIn": self.opens_in, "other": self.other, "waits": self.waits,
        })
    }
}

/// The counts of what stayed behind, by why. (Their titles only when they're asked for: [`left_groups`].)
pub fn left_json(left: &Left) -> Value {
    Value::Object(left.groups().map(|(why, g)| (why.word().to_owned(), json!(g.n))).collect())
}

/// What stayed behind with its titles, a group for each why.
pub fn left_groups(left: &Left) -> Value {
    left.groups().map(|(why, g)| json!({ "why": why.word(), "n": g.n, "titles": g.titles })).collect()
}

/// A run taken out, as the page hears of it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct TakenOut {
    pub run: String,
    /// What went.
    pub counts: Counts,
    pub stayed: Stayed,
}

impl TakenOut {
    pub fn to_json(&self) -> Value {
        json!({ "run": self.run, "counts": self.counts.to_json(),
                "stayed": { "n": self.stayed.n, "spaces": self.stayed.spaces } })
    }
}

/// The person's own things in the spaces a run made: those spaces stay, with only them.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Stayed {
    /// Tabs, pinned or not, and folders.
    pub n: usize,
    pub spaces: Vec<String>,
}

/// The id something of a source has in the library, the same at every import.
pub(crate) fn id_of(app: &str, key: &str) -> String {
    let id = format!("{app}:{key}");
    // (Too long for the store, or with something in it an id shouldn't have: its number stands in.)
    if key.is_empty() || js::len16(&id) > ID_MAX || key.chars().any(|c| c.is_control()) {
        return format!("{app}:{}", digest(key));
    }
    id
}

fn own_page_or_empty(item: &Item) -> bool {
    match item.target {
        LibTarget::Margin { .. } => true,
        LibTarget::Web { .. } => item.custom_title.is_none() && matches!(&*item.url, "" | "about:blank"),
        LibTarget::App { .. } => false,
    }
}

/// Whether the library is as Margin made it: its own first space, with only empty tabs and Margin's own pages.
pub fn untouched(s: &LibState) -> bool {
    let [only] = s.spaces.as_slice() else { return false };
    (&*only.name, &*only.emoji, &*only.color) == FIRST_SPACE
        && only.theme.is_none()
        && only.background.is_none()
        && only.looks.is_empty()
        && !only.painted
        && only.profile.is_none()
        && only.profiles.is_empty()
        && s.pins.is_empty()
        && s.folders.is_empty()
        && s.favorites.is_empty()
        && s.splits.is_empty()
        && s.air_traffic.is_empty()
        && s.kept.values().all(|k| own_page_or_empty(k))
}

/// Whether nobody has anything in the library yet: no space, or the untouched first one.
pub fn is_new(s: &LibState) -> bool {
    s.spaces.is_empty() || untouched(s)
}

/// The changes from `before` to a new state, with the runs' records: one save.
pub(crate) fn changes(before: &LibState, after: &LibState, records: &[(String, Run)]) -> Vec<Change> {
    let mut out = values::diff(before, after);
    out.extend(records.iter().map(|(id, run)| Change::Set {
        collection: "imports",
        id: id.clone(),
        value: run.to_json(),
    }));
    out
}

// ---- bringing --------------------------------------------------------------------------------------------------------

/// The plan's chosen part into the library.
pub fn bring(s: &LibState, imports: &Map<String, Value>, plan: &Plan, choice: &Choice, env: &Env) -> Done {
    let runs = runs(imports);
    let of = |id: &Option<String>| {
        id.as_ref().and_then(|id| runs.iter().find(|(i, r)| i == id && r.undone.is_none() && r.app == plan.app))
    };
    let (instead, into) = (of(&choice.instead), of(&choice.into));
    let opens_in = if browsers::known(&choice.opens_in) { &choice.opens_in } else { browsers::DEFAULT };

    let file = file_space(plan, &runs);
    let taken: Vec<&PlanSpace> = plan
        .spaces
        .iter()
        .filter(|sp| choice.spaces.as_ref().is_none_or(|keys| keys.contains(&sp.key)))
        .map(|sp| file.as_ref().unwrap_or(sp))
        .filter(|sp| into.is_none_or(|(_, run)| run.chosen.contains(&id_of(&plan.app, &sp.key))))
        .collect();

    // What the run before had and this choice doesn't: out first.
    let wanted = instead.map(|_| wanted(plan, &taken, choice)).unwrap_or_default();
    let mut base = s.clone();
    if let Some((_, run)) = instead {
        let out = unwanted(s, &run.made, &wanted);
        base = without(s, &out, run.went.as_ref(), env.letters).0;
    }

    let gone: HashSet<(&'static str, String)> = if choice.again {
        HashSet::new()
    } else {
        let mut all = brought(&runs, &plan.app);
        for (c, id) in all_ids(s) {
            all.remove(&(c, id.to_owned()));
        }
        all
    };
    let mut w = Work::new(&base, plan, opens_in, gone, instead.map(|(_, r)| &r.made));
    if into.is_none() {
        for sp in &taken {
            w.space(sp);
        }
    }
    let personal =
        (!env.keep_personal && untouched(&base)).then(|| base.spaces[0].clone()).filter(|_| !w.made.spaces.is_empty());
    if choice.favorites {
        w.favorites(&plan.favorites, env.per_profile, &taken);
    }
    for sp in &taken {
        if into.is_none() {
            w.rows_of(sp);
        }
        if choice.other {
            w.other(sp);
        }
    }
    // The offer counts only what pressing it would add, by the very same rules as the press itself.
    let other = if !choice.other && taken.iter().any(|sp| !sp.other.is_empty()) {
        let mut more = Work::new(&w.state, plan, opens_in, w.gone.clone(), None);
        for sp in &taken {
            more.other(sp);
        }
        more.made.pins.len()
    } else {
        0
    };
    if choice.rules {
        w.rules(&plan.rules, &taken);
    }
    if choice.archive {
        w.archive(&plan.archive, &taken, env.now);
    }
    let Work { state, made, had, mut left, .. } = w;
    let mut state = state;
    if let (Some(p), Some(to)) = (&personal, made.spaces.first()) {
        state = space_gone(&state, &p.id, &Str::from(to.as_str()));
    }

    // The record.
    let new = made.counts();
    let mut run = Run { app: plan.app.clone(), at: env.now, opens_in: opens_in.to_owned(), ..Run::default() };
    run.chosen = taken.iter().map(|sp| id_of(&plan.app, &sp.key)).collect();
    run.went = personal.map(|p| Went { id: p.id.to_string(), browser: p.browser.to_string() });
    left.add_all(&plan.left);
    if let Some((_, old)) = into {
        // The plan still has the titles. The saved record has only the counts.
        for (why, group) in old.left.groups() {
            left.count(why, group.n.saturating_sub(plan.left.n(why)));
        }
    }
    if choice.other && (into.is_none() || !made.is_empty()) {
        left.add_all(&plan.left_of_other);
    }
    // (Several profiles of a browser Margin shows pages with: each space gets its own once it's known here.)
    if browsers::known(&plan.app) && plan.profiles.len() > 1 {
        for sp in &taken {
            let id = id_of(&plan.app, &sp.key);
            let waiting = instead.is_some_and(|(_, old)| old.waits.contains_key(&id));
            if let Some(profile) = &sp.profile {
                if made.spaces.contains(&id) || (had.spaces.contains(&id) && waiting) {
                    run.waits.insert(id, profile.clone());
                }
            }
        }
    }
    let mut records = Vec::new();
    if !runs.is_empty() && !made.is_empty() {
        // A removed pin brought back by request or a folder made anew now belongs to this run alone.
        let restored: HashSet<_> = made.ids().collect();
        for (id, old) in &runs {
            if old.app != plan.app
                || old.undone.is_some()
                || Some(id) == choice.instead.as_ref()
                || Some(id) == choice.into.as_ref()
            {
                continue;
            }
            if old.made.ids().any(|item| restored.contains(&item)) {
                let mut prior = old.clone();
                prior.made.release(&restored);
                prior.waits.retain(|space, _| !restored.contains(&("spaces", space.as_str())));
                records.push((id.clone(), prior));
            }
        }
    }
    let id = match (instead, into) {
        (Some((old_id, old)), _) => {
            // (What stays is this run's now, and so is what the person removed of it: it stays removed.)
            let kept = joined(&had, &missing(&old.made, s, &wanted));
            run.made = joined(&kept, &made);
            if run.went.is_none() && old.went.as_ref().is_some_and(|w| state.spaces.iter().all(|sp| *sp.id != *w.id)) {
                run.went = old.went.clone();
            }
            if old.opens_in != opens_in {
                state = targets(&state, &had, opens_in);
            }
            records.push((old_id.clone(), old.taken_out(env.now)));
            run_id(env.now, env.letters)
        }
        (None, Some((old_id, old))) => {
            run = Run { left: Left::default(), made: joined(&old.made, &made), ..old.clone() };
            old_id.clone()
        }
        (None, None) => {
            run.made = made;
            run_id(env.now, env.letters)
        }
    };
    run.left = left;
    run.other = other;
    let id = if new.is_empty() && instead.is_none() {
        // (Nothing new: no record, but for a run that's there already.)
        into.map(|(id, _)| id.clone()).unwrap_or_default()
    } else {
        records.push((id.clone(), run.clone()));
        id
    };
    Done { state, records, id, run, new, other }
}

/// A bookmarks file chosen without a browser has no profile id. Match a later export by the bookmarks it shares
/// with a previous one (including links since removed). A different file gets its own space and folders: deleting
/// one file's space must never keep somebody from bringing in an unrelated file.
fn file_space(plan: &Plan, runs: &[(String, Run)]) -> Option<PlanSpace> {
    if plan.app != super::FROM_FILE {
        return None;
    }
    let [sp] = plan.spaces.as_slice() else { return None };
    fn collect(rows: &[Row], pins: &mut HashSet<String>) {
        for row in rows {
            match row {
                Row::Link(l) => {
                    pins.insert(id_of(super::FROM_FILE, &l.key));
                }
                Row::Folder(f) => collect(&f.rows, pins),
            }
        }
    }
    let mut pins = HashSet::new();
    collect(&sp.rows, &mut pins);
    collect(&sp.other, &mut pins);
    let previous = runs
        .iter()
        .map(|(_, r)| r)
        .filter(|r| r.app == plan.app && r.undone.is_none())
        .filter_map(|r| {
            let (_, key) = r.chosen.first()?.split_once(':')?;
            let common = r.made.pins.iter().filter(|id| pins.contains(*id)).count();
            (common > 0).then_some((common, key))
        })
        .max_by_key(|(common, _)| *common);
    let key = match previous {
        Some((_, key)) => key.to_owned(),
        None => format!("{}-{}", sp.key, digest(pins.iter().min()?)),
    };
    fn scope(rows: &mut [Row], key: &str) {
        for row in rows {
            if let Row::Folder(f) = row {
                f.key = format!("{key}:{}", f.key);
                scope(&mut f.rows, key);
            }
        }
    }
    let mut sp = sp.clone();
    if key != sp.key {
        sp.key = key;
        scope(&mut sp.rows, &sp.key);
        scope(&mut sp.other, &sp.key);
    }
    Some(sp)
}

/// Every id in the library, with its collection as the record names it.
fn all_ids(s: &LibState) -> impl Iterator<Item = (&'static str, &str)> {
    (s.spaces.iter().map(|x| ("spaces", &*x.id)))
        .chain(s.folders.iter().map(|x| ("folders", &*x.id)))
        .chain(s.pins.iter().map(|x| ("pins", &*x.id)))
        .chain(s.favorites.iter().map(|x| ("favorites", &*x.id)))
        .chain(s.air_traffic.iter().map(|x| ("rules", &*x.id)))
        .chain(s.archive.iter().map(|x| ("archive", &*x.id)))
}

/// Everything a choice takes of a plan, by its ids here. (A favorite counts as a pin too: that's what it is without room.)
fn wanted(plan: &Plan, taken: &[&PlanSpace], choice: &Choice) -> HashSet<(&'static str, String)> {
    fn rows_ids(app: &str, rows: &[Row], out: &mut HashSet<(&'static str, String)>) {
        for row in rows {
            match row {
                Row::Link(l) => {
                    out.insert(("pins", id_of(app, &l.key)));
                }
                Row::Folder(f) => {
                    out.insert(("folders", id_of(app, &f.key)));
                    rows_ids(app, &f.rows, out);
                }
            }
        }
    }
    let app = &plan.app;
    let keys: HashSet<&str> = taken.iter().map(|sp| sp.key.as_str()).collect();
    let mut out = HashSet::new();
    for sp in taken {
        out.insert(("spaces", id_of(app, &sp.key)));
        rows_ids(app, &sp.rows, &mut out);
        if choice.other {
            out.insert(("folders", id_of(app, &other_key(sp))));
            rows_ids(app, &sp.other, &mut out);
        }
    }
    if choice.favorites {
        for f in &plan.favorites {
            out.insert(("favorites", id_of(app, &f.key)));
            out.insert(("pins", id_of(app, &f.key)));
        }
    }
    if choice.rules {
        out.extend(plan.rules.iter().filter(|r| keys.contains(&*r.space)).map(|r| ("rules", id_of(app, &r.key))));
    }
    if choice.archive {
        out.extend(plan.archive.iter().filter(|a| keys.contains(&*a.space)).map(|a| ("archive", id_of(app, &a.key))));
    }
    out
}

/// What of a run isn't wanted any more; a pin or folder of it in a space that goes, too (it's brought anew where it
/// belongs).
fn unwanted(s: &LibState, made: &Made, wanted: &HashSet<(&'static str, String)>) -> Made {
    let out = |c: &'static str, ids: &[String]| -> Vec<String> {
        ids.iter().filter(|id| !wanted.contains(&(c, (*id).clone()))).cloned().collect()
    };
    let spaces = out("spaces", &made.spaces);
    let going: HashSet<&str> = spaces.iter().map(String::as_str).collect();
    let in_one = |id: &str, space: Option<&Str>| space.is_some_and(|sp| going.contains(&**sp)) && !id.is_empty();
    let pin_space: HashMap<&str, &Str> = s.pins.iter().map(|p| (&*p.id, &p.space_id)).collect();
    let folder_space: HashMap<&str, &Str> = s.folders.iter().map(|f| (&*f.id, &f.space_id)).collect();
    let mut pins = out("pins", &made.pins);
    let mut folders = out("folders", &made.folders);
    let extra = |ids: &[String], have: &[String], at: &HashMap<&str, &Str>| -> Vec<String> {
        let have: HashSet<&str> = have.iter().map(String::as_str).collect();
        ids.iter()
            .filter(|id| !have.contains(id.as_str()) && in_one(id, at.get(id.as_str()).copied()))
            .cloned()
            .collect()
    };
    pins.extend(extra(&made.pins, &pins, &pin_space));
    folders.extend(extra(&made.folders, &folders, &folder_space));
    Made {
        spaces,
        folders,
        pins,
        favorites: out("favorites", &made.favorites),
        rules: out("rules", &made.rules),
        archive: out("archive", &made.archive),
    }
}

/// What a run made, still wanted, that isn't in the library any more.
fn missing(made: &Made, s: &LibState, wanted: &HashSet<(&'static str, String)>) -> Made {
    let there: HashSet<(&'static str, &str)> = all_ids(s).collect();
    let gone = |c: &'static str, ids: &[String]| -> Vec<String> {
        ids.iter()
            .filter(|id| !there.contains(&(c, id.as_str())) && wanted.contains(&(c, (*id).clone())))
            .cloned()
            .collect()
    };
    Made {
        spaces: gone("spaces", &made.spaces),
        folders: gone("folders", &made.folders),
        pins: gone("pins", &made.pins),
        favorites: gone("favorites", &made.favorites),
        rules: gone("rules", &made.rules),
        archive: gone("archive", &made.archive),
    }
}

/// Both lists, each id once.
fn joined(a: &Made, b: &Made) -> Made {
    fn both(a: &[String], b: &[String]) -> Vec<String> {
        let mut seen: HashSet<&str> = HashSet::with_capacity(a.len() + b.len());
        a.iter().chain(b).filter(|id| seen.insert(id)).cloned().collect()
    }
    Made {
        spaces: both(&a.spaces, &b.spaces),
        folders: both(&a.folders, &b.folders),
        pins: both(&a.pins, &b.pins),
        favorites: both(&a.favorites, &b.favorites),
        rules: both(&a.rules, &b.rules),
        archive: both(&a.archive, &b.archive),
    }
}

/// The key of a space's folder of other bookmarks.
fn other_key(sp: &PlanSpace) -> String {
    format!("{}:other", sp.key)
}

/// A level of a space's pinned area: the space, and the folder it's in.
type Level = (Str, Option<Str>);

/// The library as things are put in it. (Sets and maps for what the library's own rules look up one by one: a run is
/// thousands of links.)
struct Work<'a> {
    app: &'a str,
    browser: Str,
    target: LibTarget,
    state: LibState,
    /// Brought once and not there any more.
    gone: HashSet<(&'static str, String)>,
    /// What the run it stands in for made.
    old: HashSet<(&'static str, &'a str)>,
    space_ids: HashSet<Str>,
    /// The browser's profile already chosen for each space.
    profiles: HashMap<Str, Str>,
    pin_ids: HashSet<Str>,
    favorite_ids: HashSet<Str>,
    /// Each folder's space.
    folder_space: HashMap<Str, Str>,
    /// The addresses pinned in a space, of those looked at so far.
    pinned: HashMap<Str, HashSet<String>>,
    /// The next place in a level.
    next: HashMap<Level, f64>,
    made: Made,
    /// What was there from the run it stands in for.
    had: Made,
    left: Left,
}

impl<'a> Work<'a> {
    fn new(
        base: &LibState,
        plan: &'a Plan,
        opens_in: &str,
        gone: HashSet<(&'static str, String)>,
        old: Option<&'a Made>,
    ) -> Work<'a> {
        Work {
            app: &plan.app,
            browser: opens_in.into(),
            target: LibTarget::web(opens_in, None),
            state: base.clone(),
            gone,
            old: old.map(|m| m.ids().collect()).unwrap_or_default(),
            space_ids: base.spaces.iter().map(|x| x.id.clone()).collect(),
            profiles: profiles_in(base, opens_in),
            pin_ids: base.pins.iter().map(|x| x.id.clone()).collect(),
            favorite_ids: base.favorites.iter().map(|x| x.id.clone()).collect(),
            folder_space: base.folders.iter().map(|x| (x.id.clone(), x.space_id.clone())).collect(),
            pinned: HashMap::new(),
            next: HashMap::new(),
            made: Made::default(),
            had: Made::default(),
            left: Left::default(),
        }
    }

    fn is_gone(&self, collection: &'static str, id: &str) -> bool {
        !self.gone.is_empty() && self.gone.contains(&(collection, id.to_owned()))
    }

    fn was_old(&self, collection: &'static str, id: &str) -> bool {
        self.old.contains(&(collection, id))
    }

    /// The addresses pinned in a space.
    fn pinned_in(&mut self, space: &Str) -> &mut HashSet<String> {
        let pins = &self.state.pins;
        self.pinned.entry(space.clone()).or_insert_with(|| {
            let own = pins.iter().filter(|p| p.space_id == *space);
            own.map(|p| js::normalize_url(&p.url).into_owned()).collect()
        })
    }

    /// The place after a level's last (its first: 0), and the next one after that.
    fn place(&mut self, space: &Str, folder: Option<&Str>) -> f64 {
        let s = &self.state;
        let next = self.next.entry((space.clone(), folder.cloned())).or_insert_with(|| {
            let in_it = |sp: &Str, f: &Option<Str>| sp == space && f.as_ref() == folder;
            let pins = s.pins.iter().filter(|p| in_it(&p.space_id, &p.folder_id)).filter_map(|p| p.pos);
            let folders = s.folders.iter().filter(|f| in_it(&f.space_id, &f.parent_id)).filter_map(|f| f.pos);
            let splits = s.splits.iter().filter(|g| g.pinned && in_it(&g.space_id, &g.folder_id));
            pins.chain(folders).chain(splits.filter_map(|g| g.pos)).fold(-1.0_f64, f64::max).floor() + 1.0
        });
        let at = *next;
        *next += 1.0;
        at
    }

    fn space(&mut self, sp: &PlanSpace) {
        let id = id_of(self.app, &sp.key);
        if self.space_ids.contains(id.as_str()) {
            if self.was_old("spaces", &id) {
                self.had.spaces.push(id);
            }
            return;
        }
        if self.is_gone("spaces", &id) {
            return;
        }
        let key: Str = id.as_str().into();
        Rc::make_mut(&mut self.state.spaces).push(Rc::new(Space {
            id: key.clone(),
            name: sp.name.as_str().into(),
            emoji: sp.emoji.as_str().into(),
            color: sp.color.as_deref().unwrap_or(FIRST_SPACE.2).into(),
            browser: self.browser.clone(),
            profile: None,
            own_browser: false,
            profiles: Rc::default(),
            theme: None,
            painted: false,
            looks: Rc::default(),
            background: background_of(sp.background.as_ref()).map(Rc::new),
        }));
        self.space_ids.insert(key);
        self.made.spaces.push(id);
    }

    /// The free places among the favorites; the rest pinned at the top of the first space that came.
    fn favorites(&mut self, list: &[Link], per_profile: bool, taken: &[&PlanSpace]) {
        let scope = favorites::favorite_scope_of(&self.state, None, per_profile);
        let own: Vec<&Rc<Favorite>> = self.state.favorites.iter().filter(|f| favorites::scope_of(f) == scope).collect();
        let mut urls: HashSet<String> = own.iter().map(|f| js::normalize_url(&f.url).into_owned()).collect();
        let mut n = own.len();
        let mut pos = own.iter().filter_map(|f| f.pos).fold(-1.0_f64, f64::max).floor();
        let mut rest: Vec<&Link> = Vec::new();
        for f in list {
            let id = id_of(self.app, &f.key);
            if self.favorite_ids.contains(id.as_str()) {
                if self.was_old("favorites", &id) {
                    self.had.favorites.push(id);
                }
                continue;
            }
            if self.pin_ids.contains(id.as_str()) {
                // (Pinned when there was no room; it stays there.)
                if self.was_old("pins", &id) {
                    self.left.add(LeftWhy::Favorites, &f.title);
                    self.had.pins.push(id);
                }
                continue;
            }
            if self.is_gone("favorites", &id) || self.is_gone("pins", &id) {
                self.left.add(LeftWhy::Removed, &f.title);
                continue;
            }
            if !urls.insert(js::normalize_url(&f.url).into_owned()) {
                self.left.add(LeftWhy::There, &f.title);
                continue;
            }
            if n >= FAVORITES_CAP {
                rest.push(f);
                continue;
            }
            n += 1;
            pos += 1.0;
            let key: Str = id.as_str().into();
            Rc::make_mut(&mut self.state.favorites).push(Rc::new(Favorite {
                id: key.clone(),
                scope: scope.as_str().into(),
                url: f.url.as_str().into(),
                title: f.title.as_str().into(),
                custom_title: f.name.as_deref().map(Str::from),
                pos: Some(pos),
                target: Some(self.target.clone()),
            }));
            self.favorite_ids.insert(key);
            self.made.favorites.push(id);
        }
        if rest.is_empty() {
            return;
        }
        // With only Favorites checked, the person's first space stays. Use its free places above their pins.
        let first = taken.iter().map(|sp| id_of(self.app, &sp.key)).find(|id| self.space_ids.contains(id.as_str()));
        let first =
            first.map(|id| Str::from(id.as_str())).or_else(|| self.state.spaces.first().map(|sp| sp.id.clone()));
        let Some(first) = first else {
            for f in rest {
                self.left.add(LeftWhy::Unreadable, &f.title);
            }
            return;
        };
        let top = self.top_places(&first, rest.len());
        for (i, f) in rest.into_iter().enumerate() {
            let before = self.made.pins.len();
            self.pin(f, &first, None, Some(top + i as f64));
            if self.made.pins.len() > before {
                self.left.add(LeftWhy::Favorites, &f.title);
            }
        }
    }

    /// The first of `n` places at the top of a space, before everything in it.
    fn top_places(&mut self, space: &Str, n: usize) -> f64 {
        let s = &self.state;
        let pins = s.pins.iter().filter(|p| p.space_id == *space && p.folder_id.is_none()).filter_map(|p| p.pos);
        let folders = s.folders.iter().filter(|f| f.space_id == *space && f.parent_id.is_none());
        let splits = s.splits.iter().filter(|g| g.pinned && g.space_id == *space && g.folder_id.is_none());
        let first = pins.chain(folders.filter_map(|f| f.pos)).chain(splits.filter_map(|g| g.pos)).reduce(f64::min);
        match first {
            Some(first) => first.floor() - n as f64,
            None => {
                self.next.insert((space.clone(), None), n as f64);
                0.0
            }
        }
    }

    fn rows_of(&mut self, sp: &PlanSpace) {
        let id = id_of(self.app, &sp.key);
        if !self.space_ids.contains(id.as_str()) {
            // (The person removed the whole space: what's new in it stays away with it.)
            self.count_removed(&sp.rows);
            return;
        }
        let space: Str = id.as_str().into();
        self.rows(&sp.rows, &space, None);
    }

    fn other(&mut self, sp: &PlanSpace) {
        if sp.other.is_empty() {
            return;
        }
        let id = id_of(self.app, &sp.key);
        if self.space_ids.contains(id.as_str()) {
            self.folder(&other_key(sp), OTHER_BOOKMARKS, None, &sp.other, &Str::from(id.as_str()), None);
        }
    }

    fn count_removed(&mut self, rows: &[Row]) {
        for row in rows {
            match row {
                Row::Link(l) if !self.pin_ids.contains(id_of(self.app, &l.key).as_str()) => {
                    self.left.add(LeftWhy::Removed, &l.title);
                }
                Row::Link(_) => {}
                Row::Folder(f) => self.count_removed(&f.rows),
            }
        }
    }

    /// (As deep as the plan's folders are: 16.)
    fn rows(&mut self, rows: &[Row], space: &Str, folder: Option<&Str>) {
        for row in rows {
            match row {
                Row::Link(l) => self.pin(l, space, folder, None),
                Row::Folder(f) => self.folder(&f.key, &f.name, f.emoji.as_deref(), &f.rows, space, folder),
            }
        }
    }

    /// A folder and what's in it. One that's there is followed to where the person put it; one that isn't is made when
    /// there's something to put in it.
    fn folder(&mut self, key: &str, name: &str, emoji: Option<&str>, rows: &[Row], space: &Str, parent: Option<&Str>) {
        let id = id_of(self.app, key);
        if let Some(there) = self.folder_space.get(id.as_str()).cloned() {
            let folder: Str = id.as_str().into();
            if self.was_old("folders", &id) {
                self.had.folders.push(id);
            }
            return self.rows(rows, &there, Some(&folder));
        }
        let folder: Str = id.as_str().into();
        let level = (space.clone(), parent.cloned());
        let pos = self.place(space, parent);
        let at = self.state.folders.len();
        Rc::make_mut(&mut self.state.folders).push(Rc::new(Folder {
            emoji: emoji.filter(|e| folder_icon(e)).map(Str::from),
            id: folder.clone(),
            space_id: space.clone(),
            name: name.into(),
            open: false,
            pos: Some(pos),
            parent_id: parent.cloned(),
        }));
        self.folder_space.insert(folder.clone(), space.clone());
        let made = self.made.folders.len();
        self.made.folders.push(id);
        let pins = self.made.pins.len();
        self.rows(rows, space, Some(&folder));
        if self.made.pins.len() == pins {
            // (Nothing new in it: no folder, nor any in it.)
            Rc::make_mut(&mut self.state.folders).truncate(at);
            for id in self.made.folders.drain(made..) {
                self.folder_space.remove(id.as_str());
            }
            self.next.insert(level, pos);
        }
    }

    fn pin(&mut self, l: &Link, space: &Str, folder: Option<&Str>, at: Option<f64>) {
        let id = id_of(self.app, &l.key);
        if self.pin_ids.contains(id.as_str()) {
            if self.was_old("pins", &id) {
                self.had.pins.push(id);
            }
            return;
        }
        if self.is_gone("pins", &id) {
            self.left.add(LeftWhy::Removed, &l.title);
            return;
        }
        if !self.pinned_in(space).insert(js::normalize_url(&l.url).into_owned()) {
            self.left.add(LeftWhy::There, &l.title);
            return;
        }
        let pos = at.unwrap_or_else(|| self.place(space, folder));
        let key: Str = id.as_str().into();
        Rc::make_mut(&mut self.state.pins).push(Rc::new(Pin {
            id: key.clone(),
            space_id: space.clone(),
            url: l.url.as_str().into(),
            title: l.title.as_str().into(),
            custom_title: l.name.as_deref().map(Str::from),
            folder_id: folder.cloned(),
            pos: Some(pos),
            target: Some(LibTarget::web(&self.browser, self.profiles.get(space).map(|p| &**p))),
        }));
        self.pin_ids.insert(key);
        self.made.pins.push(id);
    }

    /// The link rules whose space came, after the person's own.
    fn rules(&mut self, list: &[PlanRule], taken: &[&PlanSpace]) {
        let keys: HashSet<&str> = taken.iter().map(|sp| sp.key.as_str()).collect();
        let ids: HashSet<Str> = self.state.air_traffic.iter().map(|r| r.id.clone()).collect();
        let mut patterns: HashSet<Str> = self.state.air_traffic.iter().map(|r| r.pattern.clone()).collect();
        let mut order = self.state.air_traffic.iter().filter_map(|r| r.order).fold(-1.0_f64, f64::max);
        for r in list {
            let id = id_of(self.app, &r.key);
            let space = id_of(self.app, &r.space);
            if ids.contains(id.as_str()) {
                if self.was_old("rules", &id) {
                    self.had.rules.push(id);
                }
                continue;
            }
            if self.is_gone("rules", &id) {
                continue;
            }
            let pattern = normalize_pattern(&r.pattern).map(|p| Str::from(&*p));
            let fits = keys.contains(&*r.space)
                && self.space_ids.contains(space.as_str())
                && self.state.air_traffic.len() < AIR_TRAFFIC_CAP;
            let Some(pattern) = pattern.filter(|p| fits && patterns.insert(p.clone())) else {
                self.left.add(LeftWhy::Rules, &r.pattern);
                continue;
            };
            order += 1.0;
            Rc::make_mut(&mut self.state.air_traffic).push(Rc::new(Rule {
                id: id.as_str().into(),
                pattern,
                space_id: space.as_str().into(),
                enabled: true,
                order: Some(order),
            }));
            self.made.rules.push(id);
        }
    }

    /// The tabs open there into the Archive's free places, behind everything that's in it: none of the person's own goes
    /// for them, and Reopen Closed Tab still finds the last one closed here.
    fn archive(&mut self, list: &[Closed], taken: &[&PlanSpace], now: f64) {
        let keys: HashSet<&str> = taken.iter().map(|sp| sp.key.as_str()).collect();
        let ids: HashSet<Str> = self.state.archive.iter().map(|a| a.id.clone()).collect();
        let mut urls: HashSet<String> =
            self.state.archive.iter().map(|a| js::normalize_url(&a.url).into_owned()).collect();
        let mut last = self.state.archive.iter().map(|a| a.closed_at).fold(now + 1.0, f64::min);
        for a in list.iter().filter(|a| keys.contains(&*a.space)) {
            let id = id_of(self.app, &a.key);
            let space = id_of(self.app, &a.space);
            if ids.contains(id.as_str()) {
                if self.was_old("archive", &id) {
                    self.had.archive.push(id);
                }
                continue;
            }
            if self.is_gone("archive", &id) || !self.space_ids.contains(space.as_str()) {
                continue;
            }
            if self.state.archive.len() >= ARCHIVE_CAP {
                self.left.add(LeftWhy::Archive, &a.title);
                continue;
            }
            if !urls.insert(js::normalize_url(&a.url).into_owned()) {
                continue;
            }
            last = a.at.unwrap_or(f64::MAX).min(last - 1.0);
            Rc::make_mut(&mut self.state.archive).push(Rc::new(ArchiveEntry {
                id: id.as_str().into(),
                url: a.url.as_str().into(),
                title: a.title.as_str().into(),
                space_id: space.as_str().into(),
                fav_icon_url: "".into(),
                closed_at: last,
                target: Some(self.target.clone()),
            }));
            self.made.archive.push(id);
        }
    }
}

// ---- a run's browser -------------------------------------------------------------------------------------------------

/// Everything of a run in another browser: its spaces, pins, favorites and archived tabs, none of the person's own.
pub fn opens(s: &LibState, run: &Run, browser: &str) -> (LibState, Run) {
    let browser = if browsers::known(browser) { browser } else { browsers::DEFAULT };
    (targets(s, &run.made, browser), Run { opens_in: browser.to_owned(), ..run.clone() })
}

fn profiles_in(s: &LibState, browser: &str) -> HashMap<Str, Str> {
    s.spaces
        .iter()
        .filter_map(|sp| {
            let profile = if &*sp.browser == browser { sp.profile.as_ref() } else { sp.profiles.get(browser) };
            Some((sp.id.clone(), profile?.clone()))
        })
        .collect()
}

fn targets(s: &LibState, made: &Made, browser: &str) -> LibState {
    fn each<T: Clone>(list: &mut Rc<Vec<Rc<T>>>, ids: &[String], id: impl Fn(&T) -> &str, set: impl Fn(&mut T)) {
        let ids: HashSet<&str> = ids.iter().map(String::as_str).collect();
        if ids.is_empty() || !list.iter().any(|x| ids.contains(id(x))) {
            return;
        }
        for x in Rc::make_mut(list) {
            if ids.contains(id(x)) {
                set(Rc::make_mut(x));
            }
        }
    }
    let mut next = s.clone();
    each(
        &mut next.spaces,
        &made.spaces,
        |x| &x.id,
        |x| {
            // (The profile it had in the other browser is kept for when it goes back to that one, as `setSpaceProfile` does.)
            if *x.browser == *browser {
                return;
            }
            let profiles = Rc::make_mut(&mut x.profiles);
            match x.profile.take() {
                Some(p) => profiles.insert(x.browser.clone(), p),
                None => profiles.remove(&x.browser),
            };
            x.profile = profiles.remove(browser);
            x.browser = browser.into();
        },
    );
    // (A space's profile there is its pins' too: none, or the one it had before.)
    let profiles = profiles_in(&next, browser);
    let target = |space: Option<&Str>| Some(LibTarget::web(browser, space.and_then(|s| profiles.get(s)).map(|p| &**p)));
    each(&mut next.pins, &made.pins, |x| &x.id, |x| x.target = target(Some(&x.space_id)));
    each(&mut next.favorites, &made.favorites, |x| &x.id, |x| x.target = target(None));
    each(&mut next.archive, &made.archive, |x| &x.id, |x| x.target = target(Some(&x.space_id)));
    next
}

/// Margin's copy of the extension linked in one of a browser's profiles: the spaces that waited for it are that profile's
/// now, with the run's pins in them. `folder`: the profile's folder's name; `profile`: its id here. The records that
/// changed; none: nobody waited.
pub fn linked(
    s: &LibState,
    imports: &Map<String, Value>,
    browser: &str,
    folder: &str,
    profile: &str,
) -> (LibState, Vec<(String, Run)>) {
    let mut next = s.clone();
    let mut records = Vec::new();
    let active: Vec<_> = runs(imports)
        .into_iter()
        .filter(|(_, r)| r.app == browser && r.undone.is_none() && r.opens_in == browser)
        .collect();
    let mut given: HashSet<Str> = HashSet::new();
    // A second import may have added pins to the first one's space while it was waiting.
    let mut pins = HashSet::new();
    for (id, mut run) in active {
        pins.extend(run.made.pins.iter().cloned());
        let spaces: HashSet<String> = run.waits.iter().filter(|(_, f)| *f == folder).map(|(s, _)| s.clone()).collect();
        if spaces.is_empty() {
            continue;
        }
        for sp in Rc::make_mut(&mut next.spaces) {
            // (One the person gave a browser or profile of their own meanwhile keeps it.)
            if spaces.contains(&*sp.id) && *sp.browser == *browser && sp.profile.is_none() {
                given.insert(sp.id.clone());
                Rc::make_mut(sp).profile = Some(profile.into());
            }
        }
        run.waits.retain(|space, _| !spaces.contains(space));
        records.push((id, run));
    }
    if !given.is_empty() {
        let target = LibTarget::web(browser, Some(profile));
        let default = Some(LibTarget::web(browser, None));
        for p in Rc::make_mut(&mut next.pins) {
            if given.contains(&p.space_id) && pins.contains(&*p.id) && p.target == default {
                Rc::make_mut(p).target = Some(target.clone());
            }
        }
    }
    (next, records)
}

// ---- taking out ------------------------------------------------------------------------------------------------------

/// Everything a run made out of the library again, renamed or moved or not. The person's own things stay: one in a folder
/// that goes moves up to where the folder was, a space with something of theirs in it stays with only that, a page that's
/// open stays as a tab. `letters`: for the first space's id, if it must be made anew.
pub fn take_out(s: &LibState, id: &str, run: &Run, now: f64, letters: &str) -> (LibState, Run, TakenOut) {
    let counts = run.made.still_in(s).counts();
    let (next, stayed) = without(s, &run.made, run.went.as_ref(), letters);
    let counts = Counts { spaces: counts.spaces - stayed.spaces.len(), ..counts };
    (next, run.taken_out(now), TakenOut { run: id.to_owned(), counts, stayed })
}

fn without(s: &LibState, made: &Made, went: Option<&Went>, letters: &str) -> (LibState, Stayed) {
    fn set(ids: &[String]) -> HashSet<&str> {
        ids.iter().map(String::as_str).collect()
    }
    let mut next = moved_up(s, made);
    let (pins, folders) = (set(&made.pins), set(&made.folders));
    let (favorites, rules, archive) = (set(&made.favorites), set(&made.rules), set(&made.archive));
    if next.pins.iter().any(|p| pins.contains(&*p.id)) {
        Rc::make_mut(&mut next.pins).retain(|p| !pins.contains(&*p.id));
    }
    if next.folders.iter().any(|f| folders.contains(&*f.id)) {
        Rc::make_mut(&mut next.folders).retain(|f| !folders.contains(&*f.id));
    }
    if next.favorites.iter().any(|f| favorites.contains(&*f.id)) {
        Rc::make_mut(&mut next.favorites).retain(|f| !favorites.contains(&*f.id));
    }
    if next.air_traffic.iter().any(|r| rules.contains(&*r.id)) {
        Rc::make_mut(&mut next.air_traffic).retain(|r| !rules.contains(&*r.id));
    }
    if next.archive.iter().any(|a| archive.contains(&*a.id)) {
        Rc::make_mut(&mut next.archive).retain(|a| !archive.contains(&*a.id));
    }
    next = settle_bindings(&next);

    let mut stayed = Stayed::default();
    let mut go: Vec<Str> = Vec::new();
    let spaces = set(&made.spaces);
    for sp in next.spaces.iter().filter(|sp| spaces.contains(&*sp.id)) {
        let own = own_things(&next, &sp.id);
        if own == 0 && !next.air_traffic.iter().any(|r| r.space_id == sp.id) {
            go.push(sp.id.clone());
        } else {
            stayed.n += own;
            stayed.spaces.push(sp.id.to_string());
        }
    }
    if go.is_empty() {
        return (next, stayed);
    }
    if next.spaces.iter().all(|sp| go.contains(&sp.id)) {
        // No space would be left: Margin's own first one comes back.
        let (name, emoji, color) = FIRST_SPACE;
        let id = went.map_or_else(|| format!("sp-{letters}"), |w| w.id.clone());
        let browser = went.map(|w| w.browser.as_str()).filter(|b| browsers::known(b)).unwrap_or(browsers::DEFAULT);
        Rc::make_mut(&mut next.spaces).push(Rc::new(Space {
            id: id.as_str().into(),
            name: name.into(),
            emoji: emoji.into(),
            color: color.into(),
            browser: browser.into(),
            profile: None,
            own_browser: false,
            profiles: Rc::default(),
            theme: None,
            painted: false,
            looks: Rc::default(),
            background: None,
        }));
    }
    let to = next.spaces.iter().find(|sp| !go.contains(&sp.id)).map(|sp| sp.id.clone());
    if let Some(to) = to {
        for id in &go {
            next = space_gone(&next, id, &to);
        }
    }
    (next, stayed)
}

/// What a space has in it besides Margin's own pages: pins, folders, splits, tabs.
fn own_things(s: &LibState, space: &Str) -> usize {
    let pins: HashSet<&str> = s.pins.iter().filter(|p| p.space_id == *space).map(|p| &*p.id).collect();
    // (A pin and its open page are one thing.)
    let tab = |k: &Rc<Item>| {
        k.space_id == *space && !own_page_or_empty(k) && k.pinned_by.as_deref().is_none_or(|p| !pins.contains(p))
    };
    pins.len() + s.folders.iter().filter(|f| f.space_id == *space).count() + s.kept.values().filter(|k| tab(k)).count()
}

/// A space with nothing of its own left out of the library: its windows, Margin's pages in it and the tabs closed in it
/// go to `to`.
fn space_gone(s: &LibState, space: &Str, to: &Str) -> LibState {
    let mut next = s.clone();
    Rc::make_mut(&mut next.spaces).retain(|sp| sp.id != *space);
    if s.windows.values().any(|v| v == space) {
        for v in Rc::make_mut(&mut next.windows).values_mut().filter(|v| **v == *space) {
            *v = to.clone();
        }
    }
    if s.kept.values().any(|k| k.space_id == *space) {
        for k in Rc::make_mut(&mut next.kept).values_mut().filter(|k| k.space_id == *space) {
            Rc::make_mut(k).space_id = to.clone();
        }
    }
    if s.archive.iter().any(|a| a.space_id == *space) {
        for a in Rc::make_mut(&mut next.archive).iter_mut().filter(|a| a.space_id == *space) {
            Rc::make_mut(a).space_id = to.clone();
        }
    }
    if s.splits.iter().any(|g| g.space_id == *space) {
        for g in Rc::make_mut(&mut next.splits).iter_mut().filter(|g| g.space_id == *space) {
            Rc::make_mut(g).space_id = to.clone();
        }
    }
    // (A rule into a space that's gone says nothing any more, as when a space is deleted.)
    if s.air_traffic.iter().any(|r| r.space_id == *space) {
        Rc::make_mut(&mut next.air_traffic).retain(|r| r.space_id != *space);
    }
    next
}

/// One of a level's things as it's moved.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Thing<'a> {
    Pin(&'a str),
    Folder(&'a str),
}

/// The person's own pins and folders in the folders that go, moved up to where the folder was. (What the run made is still
/// there.) A level nothing moves up in is left as it is.
fn moved_up(s: &LibState, made: &Made) -> LibState {
    let pins: HashSet<&str> = made.pins.iter().map(String::as_str).collect();
    let folders: HashSet<&str> = made.folders.iter().map(String::as_str).collect();
    let spaces: HashMap<&str, &Str> = s.folders.iter().map(|f| (&*f.id, &f.space_id)).collect();
    // (A folder counts as a thing's own only in the same space, as the library's rules have it.)
    let of = |space: &Str, folder: Option<&'_ Str>| -> Option<Str> {
        folder.filter(|f| spaces.get(&***f).is_some_and(|sp| *sp == space)).cloned()
    };
    let own_in_one =
        s.pins.iter().any(|p| !pins.contains(&*p.id) && p.folder_id.as_deref().is_some_and(|f| folders.contains(f)))
            || s.folders
                .iter()
                .any(|f| !folders.contains(&*f.id) && f.parent_id.as_deref().is_some_and(|p| folders.contains(p)))
            || s.splits.iter().any(|g| g.folder_id.as_deref().is_some_and(|f| folders.contains(f)));
    if !own_in_one {
        return s.clone();
    }
    let mut levels: HashMap<Level, Vec<(f64, Thing)>> = HashMap::new();
    for (i, f) in s.folders.iter().enumerate() {
        let level = (f.space_id.clone(), of(&f.space_id, f.parent_id.as_ref()));
        levels.entry(level).or_default().push((f.pos.unwrap_or(i as f64), Thing::Folder(&f.id)));
    }
    for (i, p) in s.pins.iter().enumerate() {
        let level = (p.space_id.clone(), of(&p.space_id, p.folder_id.as_ref()));
        levels.entry(level).or_default().push((p.pos.unwrap_or(i as f64), Thing::Pin(&p.id)));
    }
    for l in levels.values_mut() {
        l.sort_by(|a, b| js::num_cmp(a.0, b.0));
    }

    /// What stays of a folder that goes, in its order.
    fn staying<'a>(
        space: &Str,
        folder: &str,
        levels: &HashMap<Level, Vec<(f64, Thing<'a>)>>,
        goes: &dyn Fn(&Thing) -> bool,
        seen: &mut HashSet<String>,
    ) -> Vec<Thing<'a>> {
        if !seen.insert(folder.to_owned()) {
            return Vec::new(); // (folders in a circle)
        }
        let mut out = Vec::new();
        for (_, x) in levels.get(&(space.clone(), Some(folder.into()))).into_iter().flatten() {
            match x {
                Thing::Folder(f) if goes(x) => out.extend(staying(space, f, levels, goes, seen)),
                x if goes(x) => {}
                x => out.push(*x),
            }
        }
        out
    }
    let goes = |x: &Thing| match x {
        Thing::Pin(id) => pins.contains(id),
        Thing::Folder(id) => folders.contains(id),
    };
    let mut moves: HashMap<Thing, (Option<Str>, f64)> = HashMap::new();
    for ((space, folder), list) in &levels {
        if folder.as_ref().is_some_and(|f| folders.contains(&**f)) {
            continue; // (goes itself: looked at from the level it's in)
        }
        let mut out: Vec<Thing> = Vec::with_capacity(list.len());
        let mut up = false;
        for (_, x) in list {
            match x {
                Thing::Folder(f) if goes(x) => {
                    let inside = staying(space, f, &levels, &goes, &mut HashSet::new());
                    up |= !inside.is_empty();
                    out.extend(inside);
                }
                x if goes(x) => {}
                x => out.push(*x),
            }
        }
        if up {
            for (i, x) in out.into_iter().enumerate() {
                moves.insert(x, (folder.clone(), i as f64));
            }
        }
    }
    let mut next = s.clone();
    for p in Rc::make_mut(&mut next.pins) {
        let id = p.id.clone();
        if let Some((folder, pos)) = moves.get(&Thing::Pin(&id)) {
            let p = Rc::make_mut(p);
            (p.folder_id, p.pos) = (folder.clone(), Some(*pos));
        } else if !pins.contains(&*id) && p.folder_id.as_deref().is_some_and(|f| folders.contains(f)) {
            Rc::make_mut(p).folder_id = None;
        }
    }
    for f in Rc::make_mut(&mut next.folders) {
        let id = f.id.clone();
        if let Some((parent, pos)) = moves.get(&Thing::Folder(&id)) {
            let f = Rc::make_mut(f);
            (f.parent_id, f.pos) = (parent.clone(), Some(*pos));
        } else if !folders.contains(&*id) && f.parent_id.as_deref().is_some_and(|p| folders.contains(p)) {
            Rc::make_mut(f).parent_id = None;
        }
    }
    // A pinned split goes to the nearest folder above that stays.
    let parents: HashMap<&str, &Option<Str>> = s.folders.iter().map(|f| (&*f.id, &f.parent_id)).collect();
    let above = |folder: &Str| {
        let mut at = Some(folder.clone());
        for _ in 0..parents.len() {
            match &at {
                Some(f) if folders.contains(&**f) => at = parents.get(&**f).and_then(|p| (*p).clone()),
                _ => return at,
            }
        }
        None
    };
    if s.splits.iter().any(|g| g.folder_id.is_some()) {
        for g in Rc::make_mut(&mut next.splits) {
            if let Some(f) = g.folder_id.clone().filter(|f| folders.contains(&**f)) {
                let g: &mut Split = Rc::make_mut(g);
                g.folder_id = above(&f);
            }
        }
    }
    next
}
