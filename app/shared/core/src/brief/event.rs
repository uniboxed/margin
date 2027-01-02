//! An event: one thing a source says happened (a PR opened or reviewed, a mail, a message, a meeting, a page
//! visited), checked before it's kept. Its words are the source's own (`text` is the message, never a model's
//! retelling), so a quote in the Brief can be found in it later.
//!
//! **Its id** is stable for the same thing: `<source>:<the source's own id>` (`github:acme/app#12`,
//! `slack:C024BE91L/1712345678.000200`, `gmail:18c1f…`). The same id again is the same thing: new, changed or the
//! same is told by its [`Event::hash`] (ledger.rs). A ref (refs.rs) names where a thing lives and an id who said it,
//! so they meet only where the source is the thing's own service: a GitHub PR's id is its ref (`github:acme/app#12`),
//! as are a Linear issue's and a Slack message's; a Jira issue read through Atlassian is `atlassian:…`, and its
//! address gives its ref (`jira:acme:OPS-7`). Give every event its address: threads join on refs.

use serde_json::{Map, Value, json};

use super::{clean, refs, time_ok};

/// The longest id (bytes).
pub const ID_MAX: usize = 200;
/// The longest title (characters).
pub const TITLE_MAX: usize = 300;
/// The longest text kept (characters): a long mail or doc is cut; its start is what a quote comes from.
pub const TEXT_MAX: usize = 4000;
/// The longest state (bytes): a short token, as `open`, `merged`, `needs_review`.
pub const STATE_MAX: usize = 32;
/// The people an event is aimed at, at most.
pub const TO_MAX: usize = 20;
/// A person's name, email or handle, at most (characters).
const PERSON_MAX: usize = 120;

/// Where an event came from. Its name is the first part of the event's id.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Source {
    /// Margin's own history (library/history.rs).
    History,
    /// Margin's spaces, pins and open tabs.
    Tabs,
    /// The OS's calendars (EventKit on the Mac), or a calendar's iCal address.
    Calendar,
    Github,
    Gmail,
    Outlook,
    Teams,
    Slack,
    Notion,
    Linear,
    Atlassian,
    Granola,
    Drive,
}

impl Source {
    pub const ALL: [Source; 13] = [
        Source::History,
        Source::Tabs,
        Source::Calendar,
        Source::Github,
        Source::Gmail,
        Source::Outlook,
        Source::Teams,
        Source::Slack,
        Source::Notion,
        Source::Linear,
        Source::Atlassian,
        Source::Granola,
        Source::Drive,
    ];

    pub fn name(self) -> &'static str {
        match self {
            Source::History => "history",
            Source::Tabs => "tabs",
            Source::Calendar => "calendar",
            Source::Github => "github",
            Source::Gmail => "gmail",
            Source::Outlook => "outlook",
            Source::Teams => "teams",
            Source::Slack => "slack",
            Source::Notion => "notion",
            Source::Linear => "linear",
            Source::Atlassian => "atlassian",
            Source::Granola => "granola",
            Source::Drive => "drive",
        }
    }

    pub fn of(name: &str) -> Option<Source> {
        Source::ALL.into_iter().find(|s| s.name() == name)
    }
}

/// What the event is about.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Kind {
    Visit,
    Tab,
    Meeting,
    PullRequest,
    Issue,
    Doc,
    Mail,
    Message,
    Transcript,
}

impl Kind {
    pub const ALL: [Kind; 9] = [
        Kind::Visit,
        Kind::Tab,
        Kind::Meeting,
        Kind::PullRequest,
        Kind::Issue,
        Kind::Doc,
        Kind::Mail,
        Kind::Message,
        Kind::Transcript,
    ];

    pub fn name(self) -> &'static str {
        match self {
            Kind::Visit => "visit",
            Kind::Tab => "tab",
            Kind::Meeting => "meeting",
            Kind::PullRequest => "pr",
            Kind::Issue => "issue",
            Kind::Doc => "doc",
            Kind::Mail => "mail",
            Kind::Message => "message",
            Kind::Transcript => "transcript",
        }
    }

    pub fn of(name: &str) -> Option<Kind> {
        Kind::ALL.into_iter().find(|k| k.name() == name)
    }
}

/// What a message does, when it does something (pulled out of a conversation: one message, one turn).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Turn {
    /// Someone asks someone to do or answer something: an open loop.
    Request,
    /// Someone says they will do a specific thing: something owed.
    Commitment,
    /// A choice is settled.
    Decision,
    /// Something is stuck or broken.
    Blocker,
    /// A fact that changes what the person should know or do.
    Context,
}

impl Turn {
    pub const ALL: [Turn; 5] = [Turn::Request, Turn::Commitment, Turn::Decision, Turn::Blocker, Turn::Context];

    pub fn name(self) -> &'static str {
        match self {
            Turn::Request => "request",
            Turn::Commitment => "commitment",
            Turn::Decision => "decision",
            Turn::Blocker => "blocker",
            Turn::Context => "context",
        }
    }

    pub fn of(name: &str) -> Option<Turn> {
        Turn::ALL.into_iter().find(|t| t.name() == name)
    }
}

/// A person as a source names them: a name, and an email and the source's own handle when it has them.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Default)]
pub struct PersonRef {
    pub name: String,
    pub email: Option<String>,
    pub handle: Option<String>,
}

impl PersonRef {
    /// Checked: names cleaned, an email only if it looks like one (lower case), a handle without spaces; None when
    /// nothing names anyone.
    pub fn checked(name: &str, email: Option<&str>, handle: Option<&str>) -> Option<PersonRef> {
        let name = clean(name, PERSON_MAX, false);
        let email = email.map(|e| clean(e, PERSON_MAX, false).to_lowercase()).filter(|e| email_ok(e));
        let handle = handle
            .map(|h| clean(h, PERSON_MAX, false))
            .map(|h| h.trim_start_matches('@').to_string())
            .filter(|h| !h.is_empty() && !h.chars().any(char::is_whitespace));
        if name.is_empty() && email.is_none() && handle.is_none() {
            return None;
        }
        Some(PersonRef { name, email, handle })
    }

    fn json(&self) -> Value {
        let mut o = Map::new();
        o.insert("name".into(), json!(self.name));
        if let Some(e) = &self.email {
            o.insert("email".into(), json!(e));
        }
        if let Some(h) = &self.handle {
            o.insert("handle".into(), json!(h));
        }
        Value::Object(o)
    }

    fn of_json(v: &Value) -> Option<PersonRef> {
        let o = v.as_object()?;
        PersonRef::checked(
            o.get("name").and_then(Value::as_str).unwrap_or(""),
            o.get("email").and_then(Value::as_str),
            o.get("handle").and_then(Value::as_str),
        )
    }
}

/// Whether text is an email address as far as joining people goes: one `@`, something either side, a dot after it,
/// no spaces.
pub fn email_ok(e: &str) -> bool {
    let mut parts = e.split('@');
    let (Some(local), Some(domain), None) = (parts.next(), parts.next(), parts.next()) else { return false };
    !local.is_empty()
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
        && !e.chars().any(char::is_whitespace)
}

/// One thing that happened, as its source says it.
#[derive(Clone, Debug, PartialEq)]
pub struct Event {
    pub id: String,
    pub source: Source,
    pub kind: Kind,
    /// When it happened (ms since 1970): the source's time, never when Margin read it.
    pub at: f64,
    pub title: String,
    /// The source's own words (a message, a mail's start, a PR's description), at most TEXT_MAX characters.
    pub text: String,
    /// Its address, as history.rs keeps one (http or https, no user name or password, no fragment).
    pub url: Option<String>,
    pub author: Option<PersonRef>,
    pub to: Vec<PersonRef>,
    pub turn: Option<Turn>,
    /// A short token of its state (`open`, `merged`, `needs_review`, `accepted`…).
    pub state: Option<String>,
    /// How much it matters to the person, 0 to 1 (the fetcher's, by rule).
    pub salience: f64,
    /// What it's about and what it names (refs.rs), worked out from its address and words: never given.
    pub refs: Vec<String>,
}

/// What an event is made from, before it's checked ([`Event::new`]).
#[derive(Clone, Debug, Default)]
pub struct Draft {
    pub id: String,
    pub kind: Option<Kind>,
    pub at: f64,
    pub title: String,
    pub text: String,
    pub url: Option<String>,
    pub author: Option<PersonRef>,
    pub to: Vec<PersonRef>,
    pub turn: Option<Turn>,
    pub state: Option<String>,
    pub salience: f64,
}

/// Why an event was refused.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refused {
    /// An id that's empty, too long, has spaces or controls, or doesn't start with a known source's name and `:`.
    Id,
    Kind,
    Time,
    /// Nothing to say: no title and no text.
    Empty,
}

impl Event {
    /// A draft checked into an event: the id names its source, the time is real, the words cleaned and cut, the
    /// address kept only as history keeps one, the state a short token, the salience in 0…1, and the refs worked out.
    pub fn new(d: Draft) -> Result<Event, Refused> {
        let source = source_of_id(&d.id).ok_or(Refused::Id)?;
        let kind = d.kind.ok_or(Refused::Kind)?;
        if !time_ok(d.at) {
            return Err(Refused::Time);
        }
        let title = clean(&d.title, TITLE_MAX, false);
        let text = clean(&d.text, TEXT_MAX, true);
        if title.is_empty() && text.is_empty() {
            return Err(Refused::Empty);
        }
        let url = d.url.as_deref().and_then(crate::library::history::address);
        let state = d.state.as_deref().map(|s| s.trim().to_lowercase()).filter(|s| state_ok(s));
        let salience = if d.salience.is_finite() { d.salience.clamp(0.0, 1.0) } else { 0.0 };
        let mut to: Vec<PersonRef> = Vec::new();
        for p in d.to {
            if to.len() < TO_MAX && !to.contains(&p) {
                to.push(p);
            }
        }
        let refs = refs::of_event(url.as_deref(), &title, &text);
        Ok(Event {
            id: d.id,
            source,
            kind,
            at: d.at,
            title,
            text,
            url,
            author: d.author,
            to,
            turn: d.turn,
            state,
            salience,
            refs,
        })
    }

    /// What tells a change apart (SHA-256, 16 hex digits): its kind, words, address, state, turn and people. Not its
    /// time or salience: a PR whose time moved with nothing else changed is the same PR.
    pub fn hash(&self) -> String {
        let people: Vec<Value> = self.author.iter().chain(&self.to).map(PersonRef::json).collect();
        let body =
            json!([self.kind.name(), self.title, self.text, self.url, self.state, self.turn.map(Turn::name), people]);
        let hex = crate::chunks::sha256_hex(&crate::data::sorted_json(&body));
        hex[..16].to_string()
    }

    /// As it's written to the ledger's file.
    pub fn json(&self) -> Value {
        let mut o = Map::new();
        o.insert("id".into(), json!(self.id));
        o.insert("kind".into(), json!(self.kind.name()));
        o.insert("at".into(), crate::data::number(self.at));
        o.insert("title".into(), json!(self.title));
        o.insert("text".into(), json!(self.text));
        if let Some(u) = &self.url {
            o.insert("url".into(), json!(u));
        }
        if let Some(a) = &self.author {
            o.insert("author".into(), a.json());
        }
        if !self.to.is_empty() {
            o.insert("to".into(), Value::Array(self.to.iter().map(PersonRef::json).collect()));
        }
        if let Some(t) = self.turn {
            o.insert("turn".into(), json!(t.name()));
        }
        if let Some(s) = &self.state {
            o.insert("state".into(), json!(s));
        }
        o.insert("salience".into(), json!(self.salience));
        Value::Object(o)
    }

    /// An event read back from the ledger's file, checked again as a new one is (its refs worked out again); None:
    /// not one.
    pub fn of_json(v: &Value) -> Option<Event> {
        let o = v.as_object()?;
        let s = |k: &str| o.get(k).and_then(Value::as_str);
        let d = Draft {
            id: s("id")?.to_string(),
            kind: Kind::of(s("kind")?),
            at: o.get("at")?.as_f64()?,
            title: s("title").unwrap_or("").to_string(),
            text: s("text").unwrap_or("").to_string(),
            url: s("url").map(str::to_string),
            author: o.get("author").and_then(PersonRef::of_json),
            to: o
                .get("to")
                .and_then(Value::as_array)
                .map(|a| a.iter().filter_map(PersonRef::of_json).collect())
                .unwrap_or_default(),
            turn: s("turn").and_then(Turn::of),
            state: s("state").map(str::to_string),
            salience: o.get("salience").and_then(Value::as_f64).unwrap_or(0.0),
        };
        Event::new(d).ok()
    }
}

/// The source an id names (`<source>:…`), when the id is one Margin keeps.
pub fn source_of_id(id: &str) -> Option<Source> {
    if id.is_empty() || id.len() > ID_MAX || id.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return None;
    }
    let (source, rest) = id.split_once(':')?;
    if rest.is_empty() {
        return None;
    }
    Source::of(source)
}

fn state_ok(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= STATE_MAX
        && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

#[cfg(test)]
#[path = "event_tests.rs"]
mod tests;
