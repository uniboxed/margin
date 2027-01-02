//! Margin's own updates: which version may come next, when Margin looks for one, and what the person is told. The rules
//! alone, for every OS; what looks, downloads and puts a version in place is each app's (the Mac's:
//! app/platforms/macos/updates/). decisions/2026-12-31-margin-updates-itself.md.
//!
//! What happened goes in (`happened`), what to do comes out. The page draws `view` (Settings › Apps & Startup) and says
//! the words; `kept` is what lasts from one start to the next. Nothing here ever restarts Margin or shows a window by
//! itself: a version that's ready is said once, and it's in place at the next quit whatever the person answers.

mod version;

pub use version::Version;

use crate::browsers::{self, Browser};
use crate::json::{self, Object};
use serde_json::{Value, json};

const MINUTE: f64 = 60_000.0;
/// How often Margin looks, once it runs.
pub const EVERY: f64 = 4.0 * 60.0 * MINUTE;
/// A start's own look, so soon after it: later than whatever else a start does.
pub const AFTER_START: f64 = 20_000.0;
/// Woken: the network is back a moment later.
pub const AFTER_WAKE: f64 = 30_000.0;
/// A start doesn't look again right after the last one did (Margin opened and closed all day).
const BETWEEN_STARTS: f64 = 60.0 * MINUTE;
/// After a look that failed: again this much later, twice as long each time, never longer than `EVERY`.
const AGAIN: f64 = 30.0 * MINUTE;
/// The card in the sidebar, put away by the person: back this much later, if Margin wasn't quit meanwhile.
pub const AWAY: f64 = 24.0 * 60.0 * MINUTE;

/// The Chrome Web Store is offered to Chrome, Edge and Brave from the extension of this version on. The feed says which one it
/// has, since Google's approval comes on a day of its own (docs/UPDATES.md "The Chrome Web Store"). 0.1.0, which was there
/// first, can't show pages, and 0.2.0's and 0.2.1's don't start in a browser Margin started. To go up when an older
/// extension won't do for this app.
const STORE_FROM: &str = "0.2.2";

/// Which versions a person gets.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Channel {
    #[default]
    Stable,
    Nightly,
}

impl Channel {
    pub fn read(name: &str) -> Option<Channel> {
        match name {
            "stable" => Some(Channel::Stable),
            "nightly" => Some(Channel::Nightly),
            _ => None,
        }
    }
    pub fn name(self) -> &'static str {
        match self {
            Channel::Stable => "stable",
            Channel::Nightly => "nightly",
        }
    }
    /// (A nightly's reader gets each stable version too, as it's newer than the nightlies before it.)
    pub fn takes(self, version: Version) -> bool {
        self == Channel::Nightly || !version.is_nightly()
    }
}

/// Why this copy can't be updated where it is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Fixed {
    /// Built on this computer: not a version Margin gave out, so none takes its place.
    Own,
    /// Opened from a disk image, or from where macOS runs a download it doesn't trust yet: nothing there can be replaced.
    Place,
}

/// Why it didn't work, as the page says it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Why {
    /// No way to the internet.
    Offline,
    /// The list of versions isn't there, isn't Margin's, or can't be read.
    Feed,
    /// The download broke off, or isn't all there.
    Download,
    /// Not signed by Margin, or not by who signed this one: thrown away.
    Signature,
    /// No room on the disk.
    Space,
    /// It couldn't be put in place. This one is as it was.
    Install,
}

impl Why {
    const ALL: [Why; 6] = [Why::Offline, Why::Feed, Why::Download, Why::Signature, Why::Space, Why::Install];
    pub fn name(self) -> &'static str {
        match self {
            Why::Offline => "offline",
            Why::Feed => "feed",
            Why::Download => "download",
            Why::Signature => "signature",
            Why::Space => "space",
            Why::Install => "install",
        }
    }
    fn read(name: &str) -> Option<Why> {
        Why::ALL.into_iter().find(|w| w.name() == name)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum State {
    /// Nothing said yet since the start.
    Idle,
    Looking,
    /// No newer one.
    Newest,
    /// There's a newer one, and it needs a newer macOS (Windows) than this computer's.
    System,
    /// There's a newer one, and it waits for the person's word.
    There(Version),
    /// Coming in: how much of it, in hundredths.
    Coming(Version, u8),
    /// All there: checked and unpacked.
    Checking(Version),
    /// Goes in place as Margin quits.
    Ready(Version),
    Restarting(Version),
    Failed(Why),
}

/// The oldest Margin an extension works with, as it says itself. A browser updates its extension by its own clock, so it
/// can be ahead of a Margin whose person waits with Restart to Update.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Needs {
    /// It names none: this one will do.
    Any,
    This(Version),
    /// It speaks a newer version of their link, so no version of it could be read.
    Newer,
}

/// What happened, as an app says it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Event {
    /// Margin started.
    Started,
    /// Time went by (each half minute or so).
    Tick,
    Woke,
    /// The person asked: Check for Updates.
    Asked,
    /// The feed's newest for this channel. `guarded`: putting it in place takes an administrator's password.
    Found(Version, bool),
    Nothing,
    /// The feed was read, and this is the extension's version it says the Chrome Web Store has.
    Store(Option<Version>),
    /// Only ones this computer's system is too old for.
    TooNew,
    /// The person's Download.
    Fetch,
    Progress(u8),
    Unpacking,
    Staged(Version),
    /// A version that isn't one: the feed's word is never taken for it.
    Unreadable,
    Failed(Why),
    /// The person's Restart to Update.
    Restart,
    /// The person's cross on the card in the sidebar.
    Hide,
    /// The quit it asked for was called off (an app that wouldn't close).
    Stayed,
    /// Margin's extension in a browser (its id) linked, or tried to, and the oldest Margin it works with.
    Met(&'static Browser, Needs),
    Channel(Channel),
    /// Download new versions by itself.
    ByItself(bool),
}

/// What the app does now, in this order.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Do {
    /// Look at the feed.
    Look,
    Download,
    /// Let go of the look or the download under way.
    Stop,
    /// Throw away what waits for the quit.
    Drop,
    /// Say it's ready, once.
    Say,
    /// Say a newer one is there, once.
    SayThere,
    /// Quit, put it in place, start again.
    Restart,
    /// This start is a new version's first: what an update has to look after, and its news.
    Updated,
}

impl Do {
    fn name(self) -> &'static str {
        match self {
            Do::Look => "look",
            Do::Download => "download",
            Do::Stop => "stop",
            Do::Drop => "drop",
            Do::Say => "say",
            Do::SayThere => "sayThere",
            Do::Restart => "restart",
            Do::Updated => "updated",
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Updates {
    running: Version,
    fixed: Option<Fixed>,
    channel: Channel,
    by_itself: bool,
    state: State,
    /// When the feed was last read (kept), and when the next look is due.
    read_at: Option<f64>,
    due: Option<f64>,
    failures: u32,
    /// The version last said (kept): once is enough, also after a start.
    said: Option<Version>,
    /// The version that ran last (kept).
    ran: Option<Version>,
    /// The one before this, on the first start of this one.
    from: Option<Version>,
    /// The download under way was asked for by the person.
    wanted: bool,
    /// Until when the card for the one that's ready is put away.
    hidden: Option<f64>,
    /// The browsers whose extension needs a newer Margin than this one.
    behind: Vec<&'static Browser>,
    /// A look was asked for because of that, once a start.
    behind_looked: bool,
    /// The extension the Chrome Web Store has, as the feed said last (kept).
    store: Option<Version>,
}

impl Updates {
    /// `kept`: what `kept` gave the last time (anything else in it is ignored).
    pub fn new(running: Version, fixed: Option<Fixed>, kept: &Object) -> Updates {
        let version = |key: &str| json::string(kept.get(key)).and_then(Version::read);
        Updates {
            running,
            fixed,
            // (Somebody who took a nightly by hand gets the next one too.)
            channel: json::string(kept.get("channel")).and_then(Channel::read).unwrap_or(if running.is_nightly() {
                Channel::Nightly
            } else {
                Channel::Stable
            }),
            by_itself: json::boolean(kept.get("byItself")).unwrap_or(true),
            state: State::Idle,
            read_at: json::num(kept.get("readAt")),
            due: None,
            failures: 0,
            said: version("said"),
            ran: version("ran"),
            from: None,
            wanted: false,
            hidden: None,
            behind: vec![],
            behind_looked: false,
            store: version("store"),
        }
    }

    /// What lasts.
    pub fn kept(&self) -> Value {
        let mut out =
            json!({ "channel": self.channel.name(), "byItself": self.by_itself, "ran": self.running.to_string() });
        if let Some(at) = self.read_at {
            out["readAt"] = json!(at);
        }
        if let Some(v) = self.said {
            out["said"] = json!(v.to_string());
        }
        if let Some(v) = self.store {
            out["store"] = json!(v.to_string());
        }
        out
    }

    pub fn state(&self) -> State {
        self.state
    }
    pub fn channel(&self) -> Channel {
        self.channel
    }

    /// `now`: milliseconds since 1970.
    pub fn happened(&mut self, event: Event, now: f64) -> Vec<Do> {
        match event {
            Event::Started => self.started(now),
            Event::Tick => self.tick(now),
            Event::Woke => {
                // (Asleep over the time of the next one: soon, once the network is back.)
                if self.due.is_some_and(|due| due <= now + AFTER_WAKE) {
                    self.due = Some(now + AFTER_WAKE);
                }
                vec![]
            }
            Event::Asked => match self.state {
                _ if self.quiet() => self.look(),
                _ => vec![],
            },
            Event::Found(version, guarded) => self.found(version, guarded, now),
            // (Under way too: what was found is gone from the feed again.)
            Event::Nothing | Event::TooNew => {
                if !matches!(self.state, State::Idle | State::Ready(_)) {
                    self.read(now);
                    self.state = if event == Event::Nothing { State::Newest } else { State::System };
                }
                vec![]
            }
            Event::Store(version) => {
                self.store = version;
                vec![]
            }
            Event::Fetch => match self.state {
                State::There(version) => {
                    self.wanted = true;
                    self.state = State::Coming(version, 0);
                    vec![Do::Download]
                }
                _ => vec![],
            },
            Event::Progress(part) => {
                if let State::Coming(version, _) = self.state {
                    self.state = State::Coming(version, part.min(100));
                }
                vec![]
            }
            Event::Unpacking => {
                if let State::Coming(version, _) = self.state {
                    self.state = State::Checking(version);
                }
                vec![]
            }
            Event::Staged(version) => self.staged(version, now),
            Event::Unreadable => {
                self.failed(Why::Feed, now);
                vec![Do::Stop]
            }
            Event::Failed(why) => self.failed(why, now),
            Event::Restart => match self.state {
                State::Ready(version) => {
                    self.state = State::Restarting(version);
                    vec![Do::Restart]
                }
                _ => vec![],
            },
            Event::Hide => {
                if matches!(self.state, State::Ready(_)) {
                    self.hidden = Some(now + AWAY);
                }
                vec![]
            }
            Event::Stayed => {
                if let State::Restarting(version) = self.state {
                    self.state = State::Ready(version);
                }
                vec![]
            }
            Event::Met(browser, needs) => self.met(browser, needs),
            Event::Channel(channel) => self.changed(channel),
            Event::ByItself(on) => self.set_by_itself(on),
        }
    }

    /// Only said where updates are (`view`), and looked for once: no notice, no window, nothing at the next start. The
    /// extension stays linked and does what it can.
    fn met(&mut self, browser: &'static Browser, needs: Needs) -> Vec<Do> {
        self.behind.retain(|b| b.id != browser.id);
        if match needs {
            Needs::Any => true,
            Needs::This(version) => version <= self.running,
            Needs::Newer => false,
        } {
            return vec![];
        }
        self.behind.push(browser);
        if self.behind_looked || !self.quiet() {
            return vec![];
        }
        self.behind_looked = true;
        self.look()
    }

    fn started(&mut self, now: f64) -> Vec<Do> {
        let (new, first) = (self.ran != Some(self.running), self.ran.is_none());
        self.from = self.ran.filter(|ran| *ran < self.running);
        self.ran = Some(self.running);
        if self.fixed.is_none() {
            // (A clock set back leaves a last look in the future: as if there had been none.)
            let last = self.read_at.filter(|at| *at <= now);
            self.due = Some(last.map_or(now, |at| at + BETWEEN_STARTS).max(now + AFTER_START));
        }
        let mut out = if new { vec![Do::Updated] } else { vec![] };
        // (Margin's first start of all: at once, since the feed has a word for its first steps too, `store`.)
        if first {
            out.extend(self.look());
        }
        out
    }

    fn tick(&mut self, now: f64) -> Vec<Do> {
        // (`EVERY` at most, whatever the clock did meanwhile.)
        if self.due.is_some_and(|due| due > now + EVERY) {
            self.due = Some(now + EVERY);
        }
        if self.hidden.is_some_and(|until| until <= now || until > now + AWAY) {
            self.hidden = None;
        }
        if self.quiet() && self.due.is_some_and(|due| due <= now) { self.look() } else { vec![] }
    }

    /// Nothing under way, and nothing ready.
    fn quiet(&self) -> bool {
        matches!(self.state, State::Idle | State::Newest | State::System | State::There(_) | State::Failed(_))
    }

    fn look(&mut self) -> Vec<Do> {
        if self.fixed.is_some() {
            return vec![];
        }
        self.state = State::Looking;
        self.wanted = false;
        vec![Do::Look]
    }

    /// The feed was read.
    fn read(&mut self, now: f64) {
        self.read_at = Some(now);
        self.failures = 0;
        self.due = Some(now + EVERY);
    }

    fn found(&mut self, version: Version, guarded: bool, now: f64) -> Vec<Do> {
        if self.state != State::Looking {
            return vec![];
        }
        self.read(now);
        // (The feed's own rule too. Here as well: whatever a feed says, never an older one, never a nightly unasked.)
        if version <= self.running || !self.channel.takes(version) {
            self.state = State::Newest;
            return vec![Do::Stop];
        }
        if self.by_itself && !guarded {
            self.state = State::Coming(version, 0);
            return vec![Do::Download];
        }
        self.state = State::There(version);
        // (What was found is let go of: the person's Download looks it up again.)
        let mut out = vec![Do::Stop];
        if self.said != Some(version) {
            self.said = Some(version);
            out.push(Do::SayThere);
        }
        out
    }

    fn staged(&mut self, version: Version, now: f64) -> Vec<Do> {
        // (One that waited since before, found again at a look, counts too.)
        if !matches!(self.state, State::Coming(..) | State::Checking(_) | State::Looking) {
            return vec![];
        }
        if version <= self.running || !self.channel.takes(version) {
            self.state = State::Newest;
            self.due = Some(now + EVERY);
            return vec![Do::Drop];
        }
        self.state = State::Ready(version);
        self.due = None;
        self.hidden = None;
        // (Asked for by the person, who sees it's ready where they asked: still said, they may have gone on since.)
        if self.said == Some(version) && !self.wanted {
            return vec![];
        }
        self.said = Some(version);
        vec![Do::Say]
    }

    fn failed(&mut self, why: Why, now: f64) -> Vec<Do> {
        if self.quiet() {
            return vec![]; // (nothing under way: an old one's word)
        }
        self.state = State::Failed(why);
        self.wanted = false;
        let wait = (AGAIN * f64::from(1u32 << self.failures.min(3))).min(EVERY);
        self.failures += 1;
        self.due = Some(now + wait);
        vec![]
    }

    fn changed(&mut self, channel: Channel) -> Vec<Do> {
        if channel == self.channel {
            return vec![];
        }
        self.channel = channel;
        let mut out = match self.state {
            // (Ready, and still one for this channel: it stays.)
            State::Ready(v) | State::Restarting(v) if channel.takes(v) => return vec![],
            State::Ready(_) | State::Restarting(_) => vec![Do::Drop],
            State::Looking | State::Coming(..) | State::Checking(_) => vec![Do::Stop],
            _ => vec![],
        };
        // (What the other channel had was said about that one.)
        self.said = None;
        self.state = State::Idle;
        out.extend(self.look());
        out
    }

    fn set_by_itself(&mut self, on: bool) -> Vec<Do> {
        self.by_itself = on;
        match self.state {
            State::There(_) if on => self.look(),
            State::Coming(version, _) if !on && !self.wanted => {
                self.state = State::There(version);
                vec![Do::Stop]
            }
            _ => vec![],
        }
    }

    /// What the page draws (`settings.updates`; app/shared/ui/updates.ts has the words).
    pub fn view(&self) -> Value {
        let mut out = json!({
            "version": self.running.to_string(), "channel": self.channel.name(), "byItself": self.by_itself,
        });
        let mut put = |key: &str, value: Value| out[key] = value;
        if self.running.is_nightly() {
            put("nightly", json!(true));
        }
        if let Some(from) = self.from {
            put("from", json!(from.to_string()));
        }
        if let Some(at) = self.read_at {
            put("readAt", json!(at));
        }
        // (A build of one's own can need more of the extension than the store's has: its folder fits it.)
        if self.fixed.is_none()
            && self.store.is_some_and(|its| Version::read(STORE_FROM).is_some_and(|from| its >= from))
        {
            put("store", json!(true));
        }
        if let Some(its) = self.store {
            put("storeVersion", json!(its.to_string()));
        }
        if !self.behind.is_empty() {
            put("behind", self.behind.iter().map(|b| json!({ "id": b.id, "name": b.name })).collect());
        }
        let state = match (self.fixed, self.state) {
            (Some(Fixed::Own), _) => "own",
            (Some(Fixed::Place), _) => "place",
            (_, State::Idle) => "idle",
            (_, State::Looking) => "looking",
            (_, State::Newest) => "newest",
            (_, State::System) => "system",
            (_, State::There(_)) => "there",
            (_, State::Coming(..)) => "coming",
            (_, State::Checking(_)) => "checking",
            (_, State::Ready(_)) => "ready",
            (_, State::Restarting(_)) => "restarting",
            (_, State::Failed(_)) => "failed",
        };
        put("state", json!(state));
        match self.state {
            State::There(v) | State::Checking(v) => put("next", json!(v.to_string())),
            State::Ready(v) | State::Restarting(v) => {
                put("next", json!(v.to_string()));
                if self.hidden.is_some() {
                    put("hidden", json!(true));
                }
            }
            State::Coming(v, part) => {
                put("next", json!(v.to_string()));
                put("part", json!(part));
            }
            State::Failed(why) => put("why", json!(why.name())),
            _ => {}
        }
        out
    }
}

impl Event {
    /// An event as an app that isn't in Rust says it: `{ is, version?, password?, part?, why?, channel?, on? }`. None:
    /// not one.
    pub fn read(o: &Object) -> Option<Event> {
        let version = || json::string(o.get("version")).and_then(Version::read);
        let part = || json::num(o.get("part")).map(|n| n.clamp(0.0, 100.0) as u8);
        Some(match json::string(o.get("is"))? {
            "started" => Event::Started,
            "tick" => Event::Tick,
            "woke" => Event::Woke,
            "asked" => Event::Asked,
            "found" => {
                version().map_or(Event::Unreadable, |v| Event::Found(v, json::boolean(o.get("password")) == Some(true)))
            }
            "nothing" => Event::Nothing,
            "store" => Event::Store(version().filter(|v| !v.is_nightly())),
            "tooNew" => Event::TooNew,
            "fetch" => Event::Fetch,
            "progress" => Event::Progress(part()?),
            "unpacking" => Event::Unpacking,
            "staged" => version().map_or(Event::Unreadable, Event::Staged),
            "failed" => Event::Failed(json::string(o.get("why")).and_then(Why::read).unwrap_or(Why::Feed)),
            "restart" => Event::Restart,
            "hide" => Event::Hide,
            "stayed" => Event::Stayed,
            "met" => Event::Met(
                json::string(o.get("browser")).and_then(browsers::get)?,
                if json::boolean(o.get("newer")) == Some(true) {
                    Needs::Newer
                } else {
                    json::string(o.get("needs")).and_then(Version::read).map_or(Needs::Any, Needs::This)
                },
            ),
            "channel" => Event::Channel(json::string(o.get("channel")).and_then(Channel::read)?),
            "byItself" => Event::ByItself(json::boolean(o.get("on"))?),
            _ => return None,
        })
    }
}

/// What an app does with one event, as JSON: `{ do, view, kept }`.
pub fn answer(updates: &mut Updates, event: Option<Event>, now: f64) -> Value {
    let todo = event.map(|e| updates.happened(e, now)).unwrap_or_default();
    json!({ "do": todo.into_iter().map(Do::name).collect::<Vec<_>>(), "view": updates.view(), "kept": updates.kept() })
}

#[cfg(test)]
mod tests;
