//! The command bar's ranking (docs/ARC-COMMAND-BAR.md Part 2 §2, Part 3 step 6): one flat list ranked as Arc's ASE2
//! ranks it, a weighted sum of features and boosts per row, with what was picked for a query learned. The rule and its
//! weights, one copy: this file. The page ranks on every keystroke (extension/shared/ranking.ts, with no call to the
//! core between keys), so it carries the same rule in TypeScript; the two are held together by shared vectors
//! (tests/fixtures/ranking.json: this file's [`WEIGHTS`] and its answers for every case, written by the Rust tests and
//! checked by them, then run through the TypeScript ranker, which must give the same rows in the same order with the
//! same scores). Either side changed alone fails its own test.
//!
//! What a row is made of ([`Candidate`]) is the page's (its tabs, pins, archived tabs, apps, the core's commands);
//! what was learned ([`Learned`]: the picks per query with their weights now, how often each row was picked) is the
//! core's (library/learned.rs), said in the state; the order is this.
//!
//! **Score** of a row that matches what's typed (each typed word must match):
//!
//! ```text
//! score = match + prior + recency + often + domain + app + learned − current − searchPage
//! ```
//!
//! - `match`: per typed word, the best of its title and address (the address `ADDRESS` lower; a command: all words in
//!   one of its phrases, its title `TITLE_PHRASE` higher): a word's start (the title's start 160, another word's 120),
//!   else inside a word (100), else its letters in order (5 per letter next to the last, 1 apart, 3 more at a word's
//!   start); each + 2 per letter typed − 0.1 per place in − 0.01 per letter of the field. Commands only from three
//!   letters inside a word (`LOOSE_COMMAND` lower); apps only by a word's start of their name.
//! - `prior` (Arc's archetype prior, the space): an open tab of this space, of another; a tab not open (kept); a pin;
//!   an archived page 0; an app 0; a command, a greyed one `COMMAND_OFF` lower.
//! - `recency` (Arc's `lastNavigated`): `RECENCY × day / (day + age)` of its last use (no use: 0).
//! - `often` (Arc's `frequencyEver`, `typeTravelUsage`): `OFTEN × f`, f the core's (0 to 1) of how often it was picked.
//! - `domain` (Arc's `exactBaseDomain`): what's typed is its site's domain, or the domain's first label.
//! - `app`: an app's name typed in full (`APP_EXACT`), or from its start (`APP_PREFIX`).
//! - `learned` (Arc's `queriesToSelectedArchetypes`): `LEARN × max(w × rel)` over the picks of this row: w the core's
//!   weight of the pick now (decayed, the last pick for its query first), rel 1 for the same text typed,
//!   `LEARN_MORE` when typed further than then, `LEARN_LESS` when typed less.
//! - `current` (Arc's `derankCurrentItemURL`): the tab in front lowered; `searchPage`: a page of search results lowered.
//!
//! **Order**: a command whose title or alias is typed in full (Arc's exact hot word) first of all; then the top hit (the
//! best row, when it's a clear match or learned for this text: `LEARN_TOP`); then the typed text's own row (Open… or
//! Search for…; none above it when the search was what was picked for this text); the engine's suggestions; the rest by
//! score (at most `OWN_MAX` with the top hit), then archived pages (`ARCHIVE_MAX`, never a search page). Ties: the
//! most recently used first, then the order given. Nothing typed: tabs then pins, by prior then last use, the tab in
//! front left out. The Actions scope: commands only, in the core's order with nothing typed; typed, one typed in full
//! first, then by score.

use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

/// The weights (Arc's are a remote configuration, not in its binary: these are Margin's, chosen so the rows keep the
/// order step 5's tests set and the boosts land where Arc's do).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Weights {
    /// A typed word found in the address, against the title.
    pub address: f64,
    /// A command's title, against its aliases.
    pub title_phrase: f64,
    /// A command matched inside a word or by scattered letters.
    pub loose_command: f64,
    /// Priors: an open tab of the window's space, of another; a tab not open of the space, of another; a pin of the
    /// space, of another; a command, and less for one that can't run now.
    pub tab_here: f64,
    pub tab_other: f64,
    pub kept_here: f64,
    pub kept_other: f64,
    pub pin_here: f64,
    pub pin_other: f64,
    pub command: f64,
    pub command_off: f64,
    /// Recency: at most this, halved a day after its last use.
    pub recency: f64,
    pub day_ms: f64,
    /// How often it was picked (the core's 0 to 1).
    pub often: f64,
    /// What's typed is its site's domain (or that domain's first label).
    pub exact_domain: f64,
    /// An app's name typed in full, from its start.
    pub app_exact: f64,
    pub app_prefix: f64,
    /// The tab in front; a page of search results.
    pub current: f64,
    pub search_page: f64,
    /// A pick learned for this text: at most this (×w×rel); this much makes it the top hit; rel for a text typed
    /// further than the pick's, and for one typed less.
    pub learn: f64,
    pub learn_top: f64,
    pub learn_more: f64,
    pub learn_less: f64,
    /// Caps: the person's rows with the top hit, archived pages, apps; what's typed before commands or apps are offered.
    pub own_max: usize,
    pub archive_max: usize,
    pub app_max: usize,
    pub typed_min: usize,
}

pub const WEIGHTS: Weights = Weights {
    address: -10.0,
    title_phrase: 5.0,
    loose_command: 40.0,
    tab_here: 30.0,
    tab_other: 10.0,
    kept_here: 25.0,
    kept_other: 8.0,
    pin_here: 20.0,
    pin_other: 8.0,
    command: 12.0,
    command_off: 30.0,
    recency: 10.0,
    day_ms: 86_400_000.0,
    often: 20.0,
    exact_domain: 40.0,
    app_exact: 100.0,
    app_prefix: 20.0,
    current: 25.0,
    search_page: 60.0,
    learn: 150.0,
    learn_top: 75.0,
    learn_more: 0.75,
    learn_less: 0.4,
    own_max: 6,
    archive_max: 3,
    app_max: 5,
    typed_min: 2,
};

impl Weights {
    /// As the vectors say them (the TypeScript's `WEIGHTS`, field by field).
    pub fn to_json(&self) -> Value {
        json!({
            "address": self.address, "titlePhrase": self.title_phrase, "looseCommand": self.loose_command,
            "tabHere": self.tab_here, "tabOther": self.tab_other, "keptHere": self.kept_here, "keptOther": self.kept_other,
            "pinHere": self.pin_here, "pinOther": self.pin_other, "command": self.command, "commandOff": self.command_off,
            "recency": self.recency, "dayMs": self.day_ms, "often": self.often, "exactDomain": self.exact_domain,
            "appExact": self.app_exact, "appPrefix": self.app_prefix, "current": self.current,
            "searchPage": self.search_page, "learn": self.learn, "learnTop": self.learn_top,
            "learnMore": self.learn_more, "learnLess": self.learn_less, "ownMax": self.own_max,
            "archiveMax": self.archive_max, "appMax": self.app_max, "typedMin": self.typed_min,
        })
    }
}

/// A row's kind (Arc's archetype).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Tab,
    Pin,
    Archive,
    App,
    Command,
}

impl Kind {
    fn of(s: &str) -> Option<Kind> {
        Some(match s {
            "tab" => Kind::Tab,
            "pin" => Kind::Pin,
            "archive" => Kind::Archive,
            "app" => Kind::App,
            "command" => Kind::Command,
            _ => return None,
        })
    }
    /// The shortest typed word found inside a word, and by its letters in order (`usize::MAX`: never), and how much
    /// lower such a match is.
    fn loose(self, w: &Weights) -> (usize, usize, f64) {
        match self {
            Kind::Tab | Kind::Pin | Kind::Archive => (1, 1, 0.0),
            Kind::Command => (3, 3, w.loose_command),
            Kind::App => (usize::MAX, usize::MAX, 0.0),
        }
    }
}

/// One row the page can offer, as the ranking reads it.
#[derive(Clone, Debug, PartialEq)]
pub struct Candidate {
    /// Its key: what a pick of it is learned by (a tab's item, a pin's id, a command's id…), its id in the answer.
    pub key: String,
    pub kind: Kind,
    pub title: String,
    /// Its page's address ('' none) and its site's domain, no `www.` ('' none).
    pub address: String,
    pub host: String,
    /// A command's phrases (its title, then its aliases; lower case).
    pub words: Vec<String>,
    /// In the window's space; open (a tab); the tab in front; a command that can't run now; a page of search results.
    pub here: bool,
    pub open: bool,
    pub current: bool,
    pub disabled: bool,
    pub search_page: bool,
    /// Its last use (ms; 0 none).
    pub used: f64,
}

/// What the core learned (library/learned.rs), as the state says it: each pick's query, row and weight now; how often
/// each row was picked (0 to 1).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Learned {
    pub picks: Vec<(String, String, f64)>,
    pub often: BTreeMap<String, f64>,
}

/// The typed text's own row: none (nothing to open or search), an address, a search.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Go {
    None,
    Url,
    Search,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Input {
    pub query: String,
    /// The time (ms) recency is measured from.
    pub now: f64,
    /// The Actions scope (commands only).
    pub actions: bool,
    pub go: Go,
    /// The engine's suggestions shown (already chosen for the text: at most four).
    pub suggestions: usize,
    pub learned: Learned,
    pub candidates: Vec<Candidate>,
}

/// One row of the answer: a candidate's key with its score, `go`, or `suggest:<n>` (no score).
#[derive(Clone, Debug, PartialEq)]
pub struct Ranked {
    pub key: String,
    pub score: Option<f64>,
}

/// A pick of the typed text's own row (Open… or Search for…, or a suggestion): learned by this key.
pub const GO_KEY: &str = "go";

// ---- text, as JavaScript reads it (UTF-16 units: positions and lengths the same on both sides) ----

/// White space as both sides split on it (Unicode's White_Space: Rust's `char::is_whitespace`).
fn space_unit(c: u16) -> bool {
    matches!(c, 0x09..=0x0D | 0x20 | 0x85 | 0xA0 | 0x1680 | 0x2000..=0x200A | 0x2028 | 0x2029 | 0x202F | 0x205F | 0x3000)
}

fn units(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

/// What's typed as it's matched: lower case, its words one space apart.
pub fn typed_text(q: &str) -> String {
    q.to_lowercase().split(char::is_whitespace).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ")
}

fn index_of(hay: &[u16], needle: &[u16], from: usize) -> Option<usize> {
    if needle.is_empty() {
        return (from <= hay.len()).then_some(from);
    }
    if needle.len() > hay.len() {
        return None;
    }
    (from..=hay.len() - needle.len()).find(|&i| hay[i..i + needle.len()] == *needle)
}

fn is_word_start(t: &[u16], i: usize) -> bool {
    i == 0 || {
        let c = t[i - 1];
        space_unit(c) || b"-_./:".iter().any(|&b| c == u16::from(b))
    }
}

/// Where `token` first starts a word of `text`.
fn word_start_at(text: &[u16], token: &[u16]) -> Option<usize> {
    let mut from = 0;
    while let Some(at) = index_of(text, token, from) {
        if is_word_start(text, at) {
            return Some(at);
        }
        from = at + 1;
    }
    None
}

/// The token's letters in order in `text` (each code point looked for from just after the last one's first unit).
fn letters_in_order(token: &str, text: &[u16]) -> f64 {
    let mut score = 0.0;
    let mut from = 0usize;
    let mut prev: i64 = -2;
    let mut buf = [0u16; 2];
    for ch in token.chars() {
        let c = ch.encode_utf16(&mut buf);
        let Some(found) = index_of(text, c, from) else { return f64::NEG_INFINITY };
        score += if found as i64 == prev + 1 { 5.0 } else { 1.0 } + if is_word_start(text, found) { 3.0 } else { 0.0 };
        prev = found as i64;
        from = found + 1;
    }
    score
}

/// A typed word's match in one field (lower case), its kind's rules: higher is better, −∞ none.
fn field_score(kind: Kind, w: &Weights, field: &[u16], token: &str, t: &[u16]) -> f64 {
    let n = field.len() as f64;
    let l = t.len() as f64;
    if let Some(at) = word_start_at(field, t) {
        return if at == 0 { 160.0 + 2.0 * l - 0.01 * n } else { 120.0 + 2.0 * l - 0.1 * at as f64 - 0.01 * n };
    }
    let (inner, scattered, loose) = kind.loose(w);
    if t.len() >= inner
        && let Some(at) = index_of(field, t, 0)
    {
        return 100.0 + 2.0 * l - 0.1 * at as f64 - 0.01 * n - loose;
    }
    if t.len() >= scattered {
        let s = letters_in_order(token, field);
        if s > f64::NEG_INFINITY {
            return s - 0.01 * n - loose;
        }
    }
    f64::NEG_INFINITY
}

/// The row's match of what's typed (its words), −∞ none.
fn match_score(c: &Candidate, w: &Weights, tokens: &[(String, Vec<u16>)]) -> f64 {
    match c.kind {
        Kind::Command => {
            let mut best = f64::NEG_INFINITY;
            for (i, phrase) in c.words.iter().enumerate() {
                let p = units(phrase);
                let mut total = 0.0;
                for (s, t) in tokens {
                    let f = field_score(c.kind, w, &p, s, t);
                    if f == f64::NEG_INFINITY {
                        total = f;
                        break;
                    }
                    total += f;
                }
                if total == f64::NEG_INFINITY {
                    continue;
                }
                let total = total + if i == 0 { w.title_phrase } else { 0.0 };
                if total > best {
                    best = total;
                }
            }
            best
        }
        _ => {
            let title = units(&c.title.to_lowercase());
            let address = units(&c.address.to_lowercase());
            let mut total = 0.0;
            for (s, t) in tokens {
                let in_title = field_score(c.kind, w, &title, s, t);
                let in_address = if c.kind == Kind::App {
                    f64::NEG_INFINITY
                } else {
                    field_score(c.kind, w, &address, s, t) + w.address
                };
                let best = in_title.max(in_address);
                if best == f64::NEG_INFINITY {
                    return best;
                }
                total += best;
            }
            total
        }
    }
}

/// How a pick's text stands to what's typed: the same 1, typed further `LEARN_MORE`, typed less `LEARN_LESS`, else 0.
fn related(w: &Weights, pick: &[u16], typed: &[u16]) -> f64 {
    if typed.is_empty() || pick.is_empty() {
        0.0
    } else if pick == typed {
        1.0
    } else if typed.starts_with(pick) {
        w.learn_more
    } else if pick.starts_with(typed) {
        w.learn_less
    } else {
        0.0
    }
}

/// The learned boost of a key for what's typed: LEARN × the best w × rel of its picks.
fn learned_for(w: &Weights, learned: &Learned, key: &str, typed: &[u16]) -> f64 {
    let mut best = 0.0f64;
    for (q, k, weight) in &learned.picks {
        if k != key {
            continue;
        }
        let v = weight * related(w, &units(q), typed);
        if v > best {
            best = v;
        }
    }
    w.learn * best
}

/// The first label of a domain ("github" of github.com).
fn first_label(host: &str) -> &str {
    host.split('.').next().unwrap_or(host)
}

fn prior(c: &Candidate, w: &Weights) -> f64 {
    match c.kind {
        Kind::Tab if c.open => {
            if c.here {
                w.tab_here
            } else {
                w.tab_other
            }
        }
        Kind::Tab => {
            if c.here {
                w.kept_here
            } else {
                w.kept_other
            }
        }
        Kind::Pin => {
            if c.here {
                w.pin_here
            } else {
                w.pin_other
            }
        }
        Kind::Archive | Kind::App => 0.0,
        Kind::Command => w.command - if c.disabled { w.command_off } else { 0.0 },
    }
}

/// A scored row.
struct Scored<'a> {
    c: &'a Candidate,
    score: f64,
    exact: bool,
    learned: f64,
}

/// The row's score for what's typed (None: no match), whether its title or alias is typed in full, its learned part.
fn score(
    c: &Candidate,
    w: &Weights,
    input: &Input,
    typed: &str,
    tokens: &[(String, Vec<u16>)],
) -> Option<(f64, bool, f64)> {
    let m = match_score(c, w, tokens);
    if m == f64::NEG_INFINITY {
        return None;
    }
    let typed_u = units(typed);
    let recency = if c.used > 0.0 { w.recency * w.day_ms / (w.day_ms + (input.now - c.used).max(0.0)) } else { 0.0 };
    let often = w.often * input.learned.often.get(&c.key).copied().unwrap_or(0.0);
    let domain = match c.kind {
        Kind::Tab | Kind::Pin | Kind::Archive
            if !c.host.is_empty() && (typed == c.host || (c.host.contains('.') && typed == first_label(&c.host))) =>
        {
            w.exact_domain
        }
        _ => 0.0,
    };
    let name = c.title.to_lowercase();
    let app = match c.kind {
        Kind::App if name == typed => w.app_exact,
        Kind::App if name.starts_with(typed) => w.app_prefix,
        _ => 0.0,
    };
    let learn = learned_for(w, &input.learned, &c.key, &typed_u);
    let current = if c.current { w.current } else { 0.0 };
    let search = if c.search_page { w.search_page } else { 0.0 };
    let exact = c.kind == Kind::Command && c.words.iter().any(|p| p == typed);
    Some((m + prior(c, w) + recency + often + domain + app + learn - current - search, exact, learn))
}

/// A clear match of what's typed (at least two characters): a tab's or pin's title or site typed from its start, or
/// each of two words or more starting a word of its title; an app's name from its start; a command each typed word
/// of which starts a word of its title or one alias (one that can run). Never a page of search results.
fn clear(c: &Candidate, typed: &str) -> bool {
    if typed.encode_utf16().count() < 2 || c.search_page {
        return false;
    }
    let words: Vec<Vec<u16>> = typed.split(' ').map(units).collect();
    match c.kind {
        Kind::App => c.title.to_lowercase().starts_with(typed),
        Kind::Command => {
            !c.disabled
                && c.words.iter().any(|p| {
                    let p = units(p);
                    words.iter().all(|t| word_start_at(&p, t).is_some())
                })
        }
        Kind::Tab | Kind::Pin => {
            let title = c.title.to_lowercase();
            let t = units(&title);
            title.starts_with(typed)
                || (words.len() > 1 && words.iter().all(|x| word_start_at(&t, x).is_some()))
                || (!c.host.is_empty() && c.host.starts_with(typed))
        }
        Kind::Archive => false,
    }
}

fn by_score(a: &Scored<'_>, b: &Scored<'_>) -> std::cmp::Ordering {
    b.score.total_cmp(&a.score).then(b.c.used.total_cmp(&a.c.used))
}

fn ranked(s: &Scored<'_>) -> Ranked {
    Ranked { key: s.c.key.clone(), score: Some(s.score) }
}

/// The rows in the order the bar shows them (see the module's words).
pub fn rank(input: &Input, w: &Weights) -> Vec<Ranked> {
    let typed = typed_text(&input.query);
    let typed_len = typed.encode_utf16().count();
    let tokens: Vec<(String, Vec<u16>)> =
        if typed.is_empty() { Vec::new() } else { typed.split(' ').map(|t| (t.to_string(), units(t))).collect() };

    if input.actions {
        let commands = input.candidates.iter().filter(|c| c.kind == Kind::Command);
        if typed.is_empty() {
            return commands.map(|c| Ranked { key: c.key.clone(), score: None }).collect();
        }
        let mut hits: Vec<Scored<'_>> = commands
            .filter_map(|c| {
                score(c, w, input, &typed, &tokens).map(|(score, exact, learned)| Scored { c, score, exact, learned })
            })
            .collect();
        hits.sort_by(|a, b| b.exact.cmp(&a.exact).then(b.score.total_cmp(&a.score)));
        return hits.iter().map(ranked).collect();
    }

    if typed.is_empty() {
        let order = |k: Kind| match k {
            Kind::Tab => 0,
            Kind::Pin => 2,
            _ => 1,
        };
        let mut rows: Vec<&Candidate> =
            input.candidates.iter().filter(|c| matches!(c.kind, Kind::Tab | Kind::Pin) && !c.current).collect();
        rows.sort_by(|a, b| {
            order(a.kind).cmp(&order(b.kind)).then(prior(b, w).total_cmp(&prior(a, w))).then(b.used.total_cmp(&a.used))
        });
        return rows.into_iter().map(|c| Ranked { key: c.key.clone(), score: Some(prior(c, w)) }).collect();
    }

    let offered = |c: &Candidate| match c.kind {
        Kind::Command | Kind::App => typed_len >= w.typed_min,
        _ => true,
    };
    let mut all: Vec<Scored<'_>> = Vec::new();
    let mut apps: Vec<Scored<'_>> = Vec::new();
    for c in input.candidates.iter().filter(|c| offered(c)) {
        if let Some((score, exact, learned)) = score(c, w, input, &typed, &tokens) {
            let s = Scored { c, score, exact, learned };
            if c.kind == Kind::App { apps.push(s) } else { all.push(s) }
        }
    }
    apps.sort_by(|a, b| b.score.total_cmp(&a.score));
    apps.truncate(w.app_max);
    // (The command typed in full: first of all, the best if more; one that can't run never.)
    let mut exact: Option<usize> = None;
    for (i, s) in all.iter().enumerate() {
        if s.exact && !s.c.disabled && exact.is_none_or(|e| s.score > all[e].score) {
            exact = Some(i);
        }
    }
    let exact = exact.map(|i| all.remove(i));
    all.extend(apps);
    all.sort_by(by_score);
    let (own, archived): (Vec<Scored<'_>>, Vec<Scored<'_>>) = all.into_iter().partition(|s| s.c.kind != Kind::Archive);
    let archived: Vec<&Scored<'_>> = archived.iter().filter(|s| !s.c.search_page).take(w.archive_max).collect();

    // The top hit: the best row when it's a clear match of the text, or learned for it; a command only when no tab or
    // pin is one; none above an address typed, nor when the search was what was picked for this text.
    let typed_u = units(&typed);
    let go_learned = if input.go == Go::Search { learned_for(w, &input.learned, GO_KEY, &typed_u) } else { 0.0 };
    let site_hit = own.iter().position(|s| matches!(s.c.kind, Kind::Tab | Kind::Pin) && clear(s.c, &typed));
    let top = match own.first() {
        Some(first) if input.go != Go::Url => {
            let learned_top = first.learned >= w.learn_top && !first.c.disabled && !first.c.search_page;
            if (clear(first.c, &typed) || learned_top) && go_learned <= first.learned {
                Some(if first.c.kind == Kind::Command && !learned_top { site_hit.unwrap_or(0) } else { 0 })
            } else {
                None
            }
        }
        _ => None,
    };

    let mut out: Vec<Ranked> = Vec::new();
    if let Some(e) = &exact {
        out.push(ranked(e));
    }
    if let Some(t) = top {
        out.push(ranked(&own[t]));
    }
    if input.go != Go::None {
        out.push(Ranked { key: GO_KEY.into(), score: None });
    }
    for i in 0..input.suggestions {
        out.push(Ranked { key: format!("suggest:{i}"), score: None });
    }
    let room = w.own_max - usize::from(top.is_some());
    out.extend(own.iter().enumerate().filter(|(i, _)| Some(*i) != top).take(room).map(|(_, s)| ranked(s)));
    out.extend(archived.into_iter().map(ranked));
    out
}

// ---- the vectors' JSON ----

fn text(o: &Map<String, Value>, k: &str) -> String {
    o.get(k).and_then(Value::as_str).unwrap_or("").to_string()
}
fn flag(o: &Map<String, Value>, k: &str) -> bool {
    o.get(k).and_then(Value::as_bool).unwrap_or(false)
}

impl Candidate {
    pub fn from_json(v: &Value) -> Option<Candidate> {
        let o = v.as_object()?;
        Some(Candidate {
            key: o.get("key")?.as_str()?.to_string(),
            kind: Kind::of(o.get("kind")?.as_str()?)?,
            title: text(o, "title"),
            address: text(o, "address"),
            host: text(o, "host"),
            words: o
                .get("words")
                .and_then(Value::as_array)
                .map(|l| l.iter().filter_map(Value::as_str).map(str::to_string).collect())
                .unwrap_or_default(),
            here: flag(o, "here"),
            open: flag(o, "open"),
            current: flag(o, "current"),
            disabled: flag(o, "disabled"),
            search_page: flag(o, "searchPage"),
            used: o.get("used").and_then(Value::as_f64).unwrap_or(0.0),
        })
    }
}

impl Learned {
    /// As the state says it (`{ picks: [[query, key, weight]], often: { key: f } }`); anything else: nothing learned.
    pub fn from_json(v: Option<&Value>) -> Learned {
        let Some(o) = v.and_then(Value::as_object) else { return Learned::default() };
        let picks = o
            .get("picks")
            .and_then(Value::as_array)
            .map(|l| {
                l.iter()
                    .filter_map(|p| {
                        let p = p.as_array()?;
                        Some((p.first()?.as_str()?.to_string(), p.get(1)?.as_str()?.to_string(), p.get(2)?.as_f64()?))
                    })
                    .collect()
            })
            .unwrap_or_default();
        let often = o
            .get("often")
            .and_then(Value::as_object)
            .map(|m| m.iter().filter_map(|(k, v)| Some((k.clone(), v.as_f64()?))).collect())
            .unwrap_or_default();
        Learned { picks, often }
    }
}

impl Input {
    pub fn from_json(v: &Value) -> Option<Input> {
        let o = v.as_object()?;
        Some(Input {
            query: text(o, "query"),
            now: o.get("now").and_then(Value::as_f64).unwrap_or(0.0),
            actions: o.get("scope").and_then(Value::as_str) == Some("actions"),
            go: match o.get("go").and_then(Value::as_str) {
                Some("url") => Go::Url,
                Some("search") => Go::Search,
                _ => Go::None,
            },
            suggestions: o.get("suggestions").and_then(Value::as_u64).unwrap_or(0) as usize,
            learned: Learned::from_json(o.get("learned")),
            candidates: o.get("candidates")?.as_array()?.iter().map(Candidate::from_json).collect::<Option<_>>()?,
        })
    }
}

/// The answer as the vectors say it (`[{ key, score? }]`).
pub fn ranked_json(rows: &[Ranked]) -> Value {
    rows.iter()
        .map(|r| match r.score {
            Some(s) => json!({ "key": r.key, "score": s }),
            None => json!({ "key": r.key }),
        })
        .collect()
}

#[cfg(test)]
#[path = "ranking_tests.rs"]
mod tests;
