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
//! score = match + prior + recency + often + visits + domain + app + learned − current − searchPage
//! ```
//!
//! - `match`: per typed word, the best of its title and address (the address `ADDRESS` lower; a command: all words in
//!   one of its phrases, its title `TITLE_PHRASE` higher): a word's start (the title's start 160, another word's 120),
//!   else inside a word (100), else its letters in order (5 per letter next to the last, 1 apart, 3 more at a word's
//!   start); each + 2 per letter typed − 0.1 per place in − 0.01 per letter of the field. Commands only from three
//!   letters inside a word (`LOOSE_COMMAND` lower), or when each letter starts a word of the phrase ("nqt": New Quick
//!   Tab; letters anywhere made "print" offer Picture in Picture); apps only by a word's start of their name; history rows by a
//!   word's start, or from three letters inside a word, never by letters in order (thousands of pages: scattered
//!   letters would match most of them).
//! - `prior` (Arc's archetype prior, the space): an open tab of this space, of another; a tab not open (kept); a pin;
//!   a page of Margin's own history (`HISTORY`: library/history.rs); an archived page 0; an app 0; a command, a greyed
//!   one `COMMAND_OFF` lower.
//! - `recency` (Arc's `lastNavigated`): `RECENCY × day / (day + age)` of its last use (no use: 0).
//! - `often` (Arc's `frequencyEver`, `typeTravelUsage`): `OFTEN × f`, f the core's (0 to 1) of how often it was picked.
//! - `visits` (Arc's `frequencyEver` for a history row; Chromium's visit count): `VISITS × n / (n + 3)`, n the page's
//!   visits Margin kept (history.rs); its `recency` is its last visit's.
//! - `domain` (Arc's `exactBaseDomain`): what's typed is its site's domain, or the domain's first label (a tab, pin,
//!   archived or history page).
//! - `app`: an app's name typed in full (`APP_EXACT`), or from its start (`APP_PREFIX`).
//! - `learned` (Arc's `queriesToSelectedArchetypes`): `LEARN × max(w × rel)` over the picks of this row: w the core's
//!   weight of the pick now (decayed, the last pick for its query first), rel 1 for the same text typed,
//!   `LEARN_MORE` when typed further than then, `LEARN_LESS` when typed less.
//! - `current` (Arc's `derankCurrentItemURL`): the tab in front lowered; `searchPage`: a page of search results lowered.
//!
//! **Order**: a command typed in full by its own name (Arc's exact hot word, held to its title or a name of several
//! words: `own_name`; "memory" or "search", words it's also known by, and a space's or folder's name alone, are
//! searched, the command right below) first of all; then the top hit (the best row, when it's a clear match or learned
//! for this text: `LEARN_TOP`; never a command that closes something, which only its words in full put first: "cl" and
//! Return closed a tab; nor the tab in front, which Return wouldn't change); then the typed text's own row (Open… or
//! Search for…; none above it when the search was what was picked for this text); the engine's suggestions; the rest by
//! score (at most `OWN_MAX` with the top hit), then archived pages (`ARCHIVE_MAX`, never a search page). Ties: the most
//! recently used first, then the order given. Nothing typed: tabs then pins, by prior then last use, the tab in front
//! left out. The Actions scope: commands only, in the core's order with nothing typed; typed, one typed in full first,
//! then by score.

use std::borrow::Cow;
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
    /// A page of Margin's own history (history.rs), and its visits (at most this, `n / (n + 3)` of it).
    pub history: f64,
    pub visits: f64,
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
    history: 5.0,
    visits: 15.0,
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
            "history": self.history, "visits": self.visits,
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
    /// A page of Margin's own history (history.rs): the core's answer to what's typed.
    History,
}

impl Kind {
    fn of(s: &str) -> Option<Kind> {
        Some(match s {
            "tab" => Kind::Tab,
            "pin" => Kind::Pin,
            "archive" => Kind::Archive,
            "app" => Kind::App,
            "command" => Kind::Command,
            "history" => Kind::History,
            _ => return None,
        })
    }
    /// The shortest typed word found inside a word, and by its letters in order (`usize::MAX`: never; a command's each
    /// starting a word), and how much lower such a match is.
    fn loose(self, w: &Weights) -> (usize, usize, f64) {
        match self {
            Kind::Tab | Kind::Pin | Kind::Archive => (1, 1, 0.0),
            Kind::Command => (3, 3, w.loose_command),
            Kind::App => (usize::MAX, usize::MAX, 0.0),
            Kind::History => (3, usize::MAX, 0.0),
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
    /// The space's or folder's name a command is made for, in its phrases (lower case; '' none).
    pub of: String,
    /// In the window's space; open (a tab); the tab in front; a command that can't run now; a page of search results.
    pub here: bool,
    pub open: bool,
    pub current: bool,
    pub disabled: bool,
    pub search_page: bool,
    /// A command that closes tabs or a window (commands.rs `CLOSES`).
    pub closes: bool,
    /// Its last use (ms; 0 none): a history row's last visit.
    pub used: f64,
    /// A history row's visits (0: not one).
    pub visits: u32,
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

/// A field's text as the rule reads it (lower case): its bytes when it's all ASCII (each byte one UTF-16 unit, so the
/// same places and lengths as JavaScript's), else its UTF-16 units. (The bytes need no copy: thousands of history
/// pages are read per keystroke.)
enum Text<'a> {
    Ascii(&'a str),
    Wide(Cow<'a, [u16]>),
}

/// A text kept lower case for the rule, read many times (history.rs keeps one for each page's title and address): its
/// UTF-16 kept too when it isn't all ASCII, so no keystroke makes it again.
#[derive(Clone, Debug, Default)]
pub struct Lowered {
    text: String,
    wide: Option<Box<[u16]>>,
}

impl Lowered {
    pub fn new(s: &str) -> Lowered {
        let text = s.to_lowercase();
        let wide = (!text.is_ascii()).then(|| units(&text).into_boxed_slice());
        Lowered { text, wide }
    }
    /// Lower case (`str::to_lowercase`'s).
    pub fn as_str(&self) -> &str {
        &self.text
    }
    fn text(&self) -> Text<'_> {
        match &self.wide {
            Some(w) => Text::Wide(Cow::Borrowed(w)),
            None => Text::Ascii(&self.text),
        }
    }
}

impl<'a> Text<'a> {
    fn of(lower: &'a str) -> Text<'a> {
        if lower.is_ascii() { Text::Ascii(lower) } else { Text::Wide(Cow::Owned(units(lower))) }
    }

    fn len(&self) -> usize {
        match self {
            Text::Ascii(s) => s.len(),
            Text::Wide(u) => u.len(),
        }
    }

    fn unit(&self, i: usize) -> u16 {
        match self {
            Text::Ascii(s) => u16::from(s.as_bytes()[i]),
            Text::Wide(u) => u[i],
        }
    }

    /// Where `needle` (its text, and its UTF-16 units) first is, at or after `from`.
    fn index_of(&self, needle: &str, units: &[u16], from: usize) -> Option<usize> {
        match self {
            Text::Ascii(s) => {
                if from > s.len() {
                    None
                } else if needle.is_ascii() {
                    s[from..].find(needle).map(|i| i + from)
                } else {
                    // (A letter outside ASCII is never in an ASCII text.)
                    None
                }
            }
            Text::Wide(u) => index_of(u, units, from),
        }
    }

    fn is_word_start(&self, i: usize) -> bool {
        i == 0 || {
            let c = self.unit(i - 1);
            space_unit(c) || b"-_./:".iter().any(|&b| c == u16::from(b))
        }
    }

    /// Where `token` first starts a word of it.
    fn word_start_at(&self, token: &str, t: &[u16]) -> Option<usize> {
        let mut from = 0;
        while let Some(at) = self.index_of(token, t, from) {
            if self.is_word_start(at) {
                return Some(at);
            }
            from = at + 1;
        }
        None
    }

    /// Whether each of the token's letters starts a word of it, in order ("nqt": New Quick Tab).
    fn initials(&self, token: &str) -> bool {
        let mut from = 0usize;
        let mut buf = [0u16; 2];
        let mut text = [0u8; 4];
        token.chars().all(|ch| {
            let c = ch.encode_utf16(&mut buf);
            let s: &str = ch.encode_utf8(&mut text);
            while let Some(at) = self.index_of(s, c, from) {
                from = at + 1;
                if self.is_word_start(at) {
                    return true;
                }
            }
            false
        })
    }

    /// The token's letters in order in it (each code point looked for from just after the last one's first unit).
    fn letters_in_order(&self, token: &str) -> f64 {
        let mut score = 0.0;
        let mut from = 0usize;
        let mut prev: i64 = -2;
        let mut buf = [0u16; 2];
        let mut text = [0u8; 4];
        for ch in token.chars() {
            let c = ch.encode_utf16(&mut buf);
            let Some(found) = self.index_of(ch.encode_utf8(&mut text), c, from) else { return f64::NEG_INFINITY };
            score +=
                if found as i64 == prev + 1 { 5.0 } else { 1.0 } + if self.is_word_start(found) { 3.0 } else { 0.0 };
            prev = found as i64;
            from = found + 1;
        }
        score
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

fn is_word_start(t: &[u16], i: usize) -> bool {
    i == 0 || {
        let c = t[i - 1];
        space_unit(c) || b"-_./:".iter().any(|&b| c == u16::from(b))
    }
}

/// A typed word's match in one field (lower case), its kind's rules: higher is better, −∞ none.
fn field_score(kind: Kind, w: &Weights, field: &Text<'_>, token: &str, t: &[u16]) -> f64 {
    let n = field.len() as f64;
    let l = t.len() as f64;
    if let Some(at) = field.word_start_at(token, t) {
        return if at == 0 { 160.0 + 2.0 * l - 0.01 * n } else { 120.0 + 2.0 * l - 0.1 * at as f64 - 0.01 * n };
    }
    let (inner, scattered, loose) = kind.loose(w);
    if t.len() >= inner
        && let Some(at) = field.index_of(token, t, 0)
    {
        return 100.0 + 2.0 * l - 0.1 * at as f64 - 0.01 * n - loose;
    }
    if t.len() >= scattered && (kind != Kind::Command || field.initials(token)) {
        let s = field.letters_in_order(token);
        if s > f64::NEG_INFINITY {
            return s - 0.01 * n - loose;
        }
    }
    f64::NEG_INFINITY
}

/// The row's match of what's typed (its words), −∞ none. `lower`: its title and address kept lower case already (a
/// history page's), else made here.
fn match_score(c: &Candidate, w: &Weights, tokens: &[(String, Vec<u16>)], lower: Option<(&Lowered, &Lowered)>) -> f64 {
    match c.kind {
        Kind::Command => {
            let mut best = f64::NEG_INFINITY;
            for (i, phrase) in c.words.iter().enumerate() {
                let p = Text::of(phrase);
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
            let owned;
            let (title, address) = match lower {
                Some((t, a)) => (t.text(), a.text()),
                None => {
                    owned = (c.title.to_lowercase(), c.address.to_lowercase());
                    let address = if c.kind == Kind::App { Text::Ascii("") } else { Text::of(&owned.1) };
                    (Text::of(&owned.0), address)
                }
            };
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
        Kind::History => w.history,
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
/// `lower`: its title and address kept lower case already (match_score).
fn score(
    c: &Candidate,
    w: &Weights,
    now: f64,
    learned: &Learned,
    typed: &Typed,
    lower: Option<(&Lowered, &Lowered)>,
) -> Option<(f64, bool, f64)> {
    let m = match_score(c, w, &typed.tokens, lower);
    if m == f64::NEG_INFINITY {
        return None;
    }
    let text = typed.text.as_str();
    let recency = if c.used > 0.0 { w.recency * w.day_ms / (w.day_ms + (now - c.used).max(0.0)) } else { 0.0 };
    let often = w.often * learned.often.get(&c.key).copied().unwrap_or(0.0);
    let visits = if c.visits > 0 {
        let n = f64::from(c.visits);
        w.visits * n / (n + 3.0)
    } else {
        0.0
    };
    let domain = match c.kind {
        Kind::Tab | Kind::Pin | Kind::Archive | Kind::History
            if !c.host.is_empty() && (text == c.host || (c.host.contains('.') && text == first_label(&c.host))) =>
        {
            w.exact_domain
        }
        _ => 0.0,
    };
    let app = match c.kind {
        Kind::App => {
            let name = c.title.to_lowercase();
            if name == text {
                w.app_exact
            } else if name.starts_with(text) {
                w.app_prefix
            } else {
                0.0
            }
        }
        _ => 0.0,
    };
    let learn = learned_for(w, learned, &c.key, &typed.units);
    let current = if c.current { w.current } else { 0.0 };
    let search = if c.search_page { w.search_page } else { 0.0 };
    let exact = c.kind == Kind::Command && c.words.iter().any(|p| p == text);
    Some((m + prior(c, w) + recency + often + visits + domain + app + learn - current - search, exact, learn))
}

/// What's typed as the rule reads it: its text (lower case, words one space apart), its words and its text as UTF-16.
pub struct Typed {
    text: String,
    tokens: Vec<(String, Vec<u16>)>,
    units: Vec<u16>,
}

impl Typed {
    pub fn new(query: &str) -> Typed {
        let text = typed_text(query);
        let tokens =
            if text.is_empty() { Vec::new() } else { text.split(' ').map(|t| (t.to_string(), units(t))).collect() };
        let units = units(&text);
        Typed { text, tokens, units }
    }
    /// Lower case, its words one space apart ('' nothing typed).
    pub fn text(&self) -> &str {
        &self.text
    }
    /// Its words.
    pub fn words(&self) -> impl Iterator<Item = &str> {
        self.tokens.iter().map(|(t, _)| t.as_str())
    }
}

/// One row's score for what's typed, as [`rank`] scores it (None: it doesn't match; nothing typed: None). `lower`:
/// its title and address kept lower case by the caller ([`Lowered`] of the same title and address). The core's own
/// answers ranked by the same rule (history.rs picks its best pages with it).
pub fn score_one(
    c: &Candidate,
    w: &Weights,
    typed: &Typed,
    now: f64,
    learned: &Learned,
    lower: Option<(&Lowered, &Lowered)>,
) -> Option<f64> {
    if typed.text.is_empty() {
        return None;
    }
    score(c, w, now, learned, typed, lower).map(|(s, _, _)| s)
}

/// A clear match of what's typed (at least two characters): a tab's, pin's or history page's title or site typed from
/// its start, or each of two words or more starting a word of its title; an app's name from its start; a command that can
/// run, by its own name (`own_name`). Never a page of search results.
fn clear(c: &Candidate, typed: &str) -> bool {
    if typed.encode_utf16().count() < 2 || c.search_page {
        return false;
    }
    let words: Vec<Vec<u16>> = typed.split(' ').map(units).collect();
    match c.kind {
        Kind::App => c.title.to_lowercase().starts_with(typed),
        Kind::Command => !c.disabled && own_name(c, typed),
        Kind::Tab | Kind::Pin | Kind::History => {
            let title = c.title.to_lowercase();
            let t = units(&title);
            title.starts_with(typed)
                || (words.len() > 1 && words.iter().all(|x| word_start_at(&t, x).is_some()))
                || (!c.host.is_empty() && c.host.starts_with(typed))
        }
        Kind::Archive => false,
    }
}

/// Whether what's typed is a command's own name, so that Return may run it: three fifths of its title or of one of its
/// names of several words, each word typed starting one of theirs (one word: from the title's start), or the first word
/// of a title of two that is one of its names too ("pin": Pin Tab). An everyday word that's only one of its other
/// names ("memory", "search"), or the start of one ("the": Themes), isn't. A command made for a space or folder: three
/// fifths of one of its names, with its verb and some of the name ("go to new york", "pin recipes"); the name alone
/// ("new york", "recipes") is searched as any other words, however many they are.
fn own_name(c: &Candidate, typed: &str) -> bool {
    let n = units(typed).len();
    let most = |p: &str| n * 5 >= units(p).len() * 3;
    if !c.of.is_empty() {
        let of = units(&c.of);
        let some_of_it = typed.split(' ').any(|t| word_start_at(&of, &units(t)).is_some());
        let verb = |p: &str| {
            let rest = p.strip_prefix(&c.of).and_then(|r| r.strip_prefix(' ')).unwrap_or(p);
            typed.split(' ').any(|t| rest.split(' ').next() == Some(t))
        };
        return c.words.iter().any(|p| p == typed || (some_of_it && most(p) && every_word(p, typed) && verb(p)));
    }
    let title = c.title.to_lowercase();
    let title = title.trim_end_matches('…');
    if !typed.contains(' ') {
        return (title.starts_with(typed) && most(title))
            || (title.split(' ').count() == 2
                && title.split(' ').next() == Some(typed)
                && c.words.iter().any(|p| p == typed));
    }
    std::iter::once(title)
        .chain(c.words.iter().map(|p| p.trim_end_matches('…')).filter(|p| p.contains(' ')))
        .any(|p| most(p) && every_word(p, typed))
}

/// Whether each word typed starts a word of the name.
fn every_word(name: &str, typed: &str) -> bool {
    let name = units(name);
    typed.split(' ').all(|t| word_start_at(&name, &units(t)).is_some())
}

/// Whether each word typed starts a word of one of a command's names.
fn any_name(c: &Candidate, typed: &str) -> bool {
    c.words.iter().any(|p| every_word(p, typed))
}

fn by_score(a: &Scored<'_>, b: &Scored<'_>) -> std::cmp::Ordering {
    b.score.total_cmp(&a.score).then(b.c.used.total_cmp(&a.c.used))
}

fn ranked(s: &Scored<'_>) -> Ranked {
    Ranked { key: s.c.key.clone(), score: Some(s.score) }
}

/// The rows in the order the bar shows them (see the module's words).
pub fn rank(input: &Input, w: &Weights) -> Vec<Ranked> {
    let t = Typed::new(&input.query);
    let typed = t.text.clone();
    let typed_len = t.units.len();

    if input.actions {
        let commands = input.candidates.iter().filter(|c| c.kind == Kind::Command);
        if typed.is_empty() {
            return commands.map(|c| Ranked { key: c.key.clone(), score: None }).collect();
        }
        let mut hits: Vec<Scored<'_>> = commands
            .filter_map(|c| {
                score(c, w, input.now, &input.learned, &t, None).map(|(score, exact, learned)| Scored {
                    c,
                    score,
                    exact,
                    learned,
                })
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
        if let Some((score, exact, learned)) = score(c, w, input.now, &input.learned, &t, None) {
            let s = Scored { c, score, exact, learned };
            if c.kind == Kind::App { apps.push(s) } else { all.push(s) }
        }
    }
    apps.sort_by(|a, b| b.score.total_cmp(&a.score));
    apps.truncate(w.app_max);
    // (The command typed in full by its own name: first of all, the best if more; one that can't run never.)
    let mut exact: Option<usize> = None;
    for (i, s) in all.iter().enumerate() {
        if s.exact && !s.c.disabled && own_name(s.c, &typed) && exact.is_none_or(|e| s.score > all[e].score) {
            exact = Some(i);
        }
    }
    let exact = exact.map(|i| all.remove(i));
    all.extend(apps);
    all.sort_by(by_score);
    let (own, archived): (Vec<Scored<'_>>, Vec<Scored<'_>>) = all.into_iter().partition(|s| s.c.kind != Kind::Archive);
    let archived: Vec<&Scored<'_>> = archived.iter().filter(|s| !s.c.search_page).take(w.archive_max).collect();

    // The top hit: the best row when it's a clear match of the text, or learned for it; a command only when no tab or
    // pin is one; none above an address typed, nor when the search was what was picked for this text. (Never a command
    // that closes something, nor the tab in front: a tab or pin that is one may take its place, another command not.)
    let typed_u = units(&typed);
    let go_learned = if input.go == Go::Search { learned_for(w, &input.learned, GO_KEY, &typed_u) } else { 0.0 };
    let may = |s: &Scored<'_>| !s.c.closes && !s.c.current;
    let command = |s: &Scored<'_>| s.c.kind == Kind::Command && !s.c.disabled;
    let site_hit = own.iter().position(|s| may(s) && matches!(s.c.kind, Kind::Tab | Kind::Pin) && clear(s.c, &typed));
    let top = match own.iter().enumerate().find(|(_, s)| may(s)) {
        Some((i, first)) if input.go != Go::Url => {
            let learned_top = first.learned >= w.learn_top && !first.c.disabled && !first.c.search_page;
            let named = command(first) && any_name(first.c, &typed);
            if !(named || learned_top || clear(first.c, &typed)) || go_learned > first.learned {
                None
            } else if named && !learned_top {
                site_hit.or((i == 0 && clear(first.c, &typed)).then_some(i))
            } else {
                Some(i)
            }
        }
        _ => None,
    };

    // A command by another of its names (typed in full, or the best row of all): right below the search, never above it.
    let second = if input.go != Go::Search || exact.is_some() || top.is_some_and(|t| command(&own[t])) {
        None
    } else {
        own.iter().position(|s| command(s) && s.exact).or_else(|| {
            own.first().filter(|s| top.is_none() && may(s) && command(s) && any_name(s.c, &typed)).map(|_| 0)
        })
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
    if let Some(s) = second {
        out.push(ranked(&own[s]));
    }
    for i in 0..input.suggestions {
        out.push(Ranked { key: format!("suggest:{i}"), score: None });
    }
    let room = w.own_max - usize::from(top.is_some()) - usize::from(second.is_some());
    out.extend(
        own.iter()
            .enumerate()
            .filter(|(i, _)| Some(*i) != top && Some(*i) != second)
            .take(room)
            .map(|(_, s)| ranked(s)),
    );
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
            of: text(o, "of"),
            here: flag(o, "here"),
            open: flag(o, "open"),
            current: flag(o, "current"),
            disabled: flag(o, "disabled"),
            search_page: flag(o, "searchPage"),
            closes: flag(o, "closes"),
            used: o.get("used").and_then(Value::as_f64).unwrap_or(0.0),
            visits: o.get("visits").and_then(Value::as_u64).map_or(0, |n| n.min(u64::from(u32::MAX)) as u32),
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
