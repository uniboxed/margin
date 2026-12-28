//! Picture in picture (docs/PICTURE-IN-PICTURE.md): a web item's playing video, drawn small over Margin's window when
//! the person leaves it, moved, resized and tucked there, its own buttons on it. One rule for every OS (this file);
//! the platform has nothing of its own: the frames are the page's (its copy's `pipFrame` pushes, encoded there:
//! extension/content/pip.ts), drawn by Margin's window's page (app/shared/ui/pip.ts), which says the person's presses
//! as page requests (`pip.*`, ui.rs).
//!
//! - **Starts** when a web item playing a video (its copy's `media` push: a source `playing` and `video`) leaves the
//!   screen in a Margin window (it was shown there, alone or in a split, and isn't now: another item picked, another
//!   space, the split left), or stops being seen with it as the person leaves Margin (Arc's start on switching apps):
//!   that window's Space no longer the one shown, Margin hidden, or another app (not one Margin hosts) brought in
//!   front (`presence`, the platform's facts: [`Presence`]); with Settings' "Picture in picture when you leave a
//!   playing video" on (`autoPip`, on when unset); or at the person's word for the item shown (`pip.open`: the command
//!   bar, a key). It's that window's.
//! - **One at a time**: a second video left replaces it (the first goes on playing, in the mini player).
//! - **Ends** when its item is back on screen (picked again, anywhere: a split's pane too; seen again as the person comes
//!   back to Margin, unless the person asked for it there: a `pip.open` one stays), when it's closed or no longer open, when its page has no video any more (`pipState` `unavailable: 'gone'`), at its ✕ (`pip.close`: its video
//!   paused, as a closed picture in picture leaves it) and at Back to Tab (`pip.back`: its item shown in that window,
//!   Margin brought in front when the person had left it).
//!   Its Margin window closed: ended with it. A video that ends stays, paused at its end (play starts it again).
//! - **Its page**: the window's page is told what it is (`{ type: 'pip', pip }`: `id` the UI's number for its item,
//!   `title`, `host`, and from its page `playing`, `ended`, `muted`, `time`, `duration`, `aspect`, `unavailable`;
//!   `null`: gone) and given its frames as they come (`{ type: 'pipFrame', … }`, only from the tab it was started in).
//! - Nothing runs while there's none: no timer, no frames; the video items are what the copies' `media` pushes said.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value, json};

use super::target::Target;
use super::{Core, object, swift_int};
use crate::json::{self, Object};

/// The frame rate asked of the page.
pub const PIP_FPS: i64 = 30;
/// The largest frame passed on (its base64 text), and the codecs the window decodes.
pub const FRAME_MAX: usize = 4 * 1024 * 1024;
pub const CODECS: &[&str] = &["avc1.42e028"];
/// The commands the person's buttons send to its page (content/pip.ts), with the argument each takes.
pub const COMMANDS: &[&str] = &["toggle", "play", "pause", "seek", "skip", "mute", "rate", "keyframe", "size"];

/// A gap between its frames this long (seconds), while its video plays, is said in Margin's log with how the frame
/// that ended it came, hop by hop ([`Flow`]).
pub const GAP_SAID: f64 = 1.0;

/// How its frames came (Margin's log only: where they stopped, hop by hop; nothing is decided by it): its start, the
/// frames come, the last one's arrival, the gaps over [`GAP_SAID`] and the longest.
#[derive(Clone, Debug, Default)]
pub struct Flow {
    pub started: f64,
    pub frames: u64,
    pub last: Option<f64>,
    pub gaps: u32,
    pub longest: f64,
}

/// The picture in picture shown now.
#[derive(Clone, Debug, PartialEq)]
pub struct Pip {
    /// The Margin window it's drawn in.
    pub window: i64,
    pub item: String,
    pub profile: String,
    /// The copy's tab its page is in: as its `media` push named it (a hint), then as its copy answered its start or its
    /// page's frames came from it.
    pub tab: Option<i64>,
    /// The copy's link epoch `tab` was known in (its answer, its frames); None: a hint only. A copy whose background
    /// started again gives every tab a new id (and an old id may be another tab's): learnt again from its page's frames
    /// then ([`Core::pip_for`]).
    pub tab_epoch: Option<String>,
    /// Asked for by the person (`pip.open`), not by leaving the item.
    pub manual: bool,
    /// What its page said last (`pipState`'s fields), for the window's page.
    pub state: Map<String, Value>,
}

/// The video items a copy's window plays (their tabs), by profile and that window.
pub type Videos = BTreeMap<(String, i64), Vec<(String, Option<i64>)>>;

/// The app in front, as the platform reads it (`presence`'s `front`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FrontApp {
    /// Margin itself.
    Margin,
    /// An app Margin hosts (shown in a Margin window: the person is in Margin still).
    Hosted,
    /// Another app with windows of its own (a Dock app): the person left Margin for it.
    App,
    /// Another app with no Dock icon (a launcher's or a menu bar app's panel over the screen): Margin's window still shows.
    Panel,
}

impl FrontApp {
    pub fn read(s: &str) -> Option<FrontApp> {
        Some(match s {
            "margin" => FrontApp::Margin,
            "hosted" => FrontApp::Hosted,
            "app" => FrontApp::App,
            "panel" => FrontApp::Panel,
            _ => return None,
        })
    }
}

/// What the platform says of Margin's windows and the app in front (`presence` input, on each change): the person sees
/// a Margin window's items while that window is on the Space shown on its display (and Margin isn't hidden: `shown`)
/// and no other app has been brought in front of it ([`Presence::seen`]). None said yet (a platform that doesn't say
/// it): every window seen.
#[derive(Clone, Debug, PartialEq)]
pub struct Presence {
    pub front: FrontApp,
    /// The Margin windows on a Space shown now, visible.
    pub shown: BTreeSet<i64>,
    /// Margin is placing a window of an app it hosts (opening it, putting it in full screen, taking it into its Space:
    /// the engine's host preparing). Its window's Space can leave the screen for a moment then (53 ms at a launch,
    /// 2026-12-05, as a Safari profile was woken and its new window put in full screen): Margin's own doing.
    pub preparing: bool,
}

impl Presence {
    /// The rule: a Margin window is seen while it's shown and the app in front is Margin, an app it hosts, or a panel
    /// over it; another app brought in front, its Space left (a swipe, Mission Control, an app's full screen) or Margin
    /// hidden: not seen.
    /// While Margin places a hosted window (`preparing`), its own Space leaving the screen with Margin or that app in
    /// front is its own doing, not the person leaving: seen still (a playing video's picture in picture flashed at
    /// it). Another app brought in front is the person's, whatever Margin is doing; and a Space left while nothing is
    /// placed is theirs too: judged as the placing ends (the facts said again then).
    pub fn seen(&self, window: i64) -> bool {
        self.front != FrontApp::App && (self.shown.contains(&window) || self.own_doing())
    }

    fn own_doing(&self) -> bool {
        self.preparing && matches!(self.front, FrontApp::Hosted | FrontApp::Margin)
    }
}

/// Picture in picture's own state (the core's `pip`).
#[derive(Default)]
pub struct PipState {
    pub current: Option<Pip>,
    /// The items each copy's window plays a video in now (its last `media` push), and their tabs.
    pub videos: Videos,
    /// The items on screen at the last look, and the Margin window each is in.
    pub on_screen: BTreeMap<String, i64>,
    /// What left the screen (with the Margin window it was in) and came on it since the last look, and whether a look
    /// is queued (the changes before it taken by that one).
    pub left: Vec<(String, i64)>,
    pub came: BTreeSet<String>,
    pub look_due: bool,
    /// The platform's facts (None: none said: every window seen), and the items shown in a window at the last look
    /// whether it was seen or not (an item that comes back on screen as its window is seen again was there all along).
    pub presence: Option<Presence>,
    pub shown_all: BTreeSet<String>,
    /// What came on screen since the last look only by its window being seen again.
    pub back: BTreeSet<String>,
    /// How the current one's frames came (the log's).
    pub flow: Flow,
    /// The pages whose frames came for no picture in picture running (a copy started again while its page was being
    /// stopped), each told to stop once, by profile and tab.
    pub strays: BTreeSet<(String, i64)>,
}

impl Core {
    /// The setting (Settings › Browsing; on when unset).
    fn auto_pip(&self) -> bool {
        self.ports.settings().get("autoPip").and_then(Value::as_bool) != Some(false)
    }

    pub(crate) fn pip_now(&self) -> Option<Pip> {
        self.pip.borrow().current.clone()
    }

    /// Whether an item plays a video now (a copy's last `media` push said so), and its profile and tab.
    fn video_of(&self, item: &str) -> Option<(String, Option<i64>)> {
        let p = self.pip.borrow();
        p.videos.iter().find_map(|((profile, _), list)| {
            list.iter().find(|(i, _)| i == item).map(|(_, tab)| (profile.clone(), *tab))
        })
    }

    /// What a Safari copy's window plays a video in now (its `media` push: route.rs).
    /// (The copy's window under an id from before its background started again, found again as this one: relearn.rs,
    /// its word replaced by this one.)
    pub(crate) fn pip_videos(&self, profile: &str, window: i64, items: Vec<(String, Option<i64>)>) {
        let old: Vec<(String, i64)> = self
            .pip
            .borrow()
            .videos
            .keys()
            .filter(|(p, w)| p == profile && *w != window && self.window_now(profile, *w) == window)
            .cloned()
            .collect();
        let mut p = self.pip.borrow_mut();
        for k in old {
            p.videos.remove(&k);
        }
        let key = (profile.to_string(), window);
        if items.is_empty() {
            p.videos.remove(&key);
        } else {
            p.videos.insert(key, items);
        }
    }

    /// The items shown now, each with its Margin window: shown in one, or a pane of its layout.
    pub(crate) fn shown_now(&self) -> BTreeMap<String, i64> {
        self.read(|s| {
            let mut out = BTreeMap::new();
            for (w, item) in &s.shown {
                out.insert(item.clone(), *w);
            }
            for (w, l) in &s.layouts {
                for item in l.items() {
                    out.entry(item.to_string()).or_insert(*w);
                }
            }
            out
        })
    }

    /// Whether the person sees a Margin window now (the platform's `presence`: [`Presence::seen`]; none said: yes).
    pub(crate) fn window_seen(&self, window: i64) -> bool {
        self.pip.borrow().presence.as_ref().is_none_or(|p| p.seen(window))
    }

    /// The platform's facts changed (`presence`): what's on screen looked at again, so a video's window no longer seen
    /// starts it and seen again ends it, as an item picked does.
    pub(crate) fn presence(&self, presence: Presence) {
        let was = self.pip.borrow().presence.clone();
        if was.as_ref() == Some(&presence) {
            return;
        }
        let seen = |p: &Option<Presence>| {
            let windows = self.ports.window_ids();
            windows.into_iter().filter(|w| p.as_ref().is_none_or(|p| p.seen(*w))).collect::<Vec<_>>()
        };
        let before = seen(&was);
        let new = Some(presence);
        if seen(&new) != before {
            self.note(format!(
                "Picture in picture: Margin's windows seen {:?} (front: {:?}, shown: {:?}{})",
                seen(&new),
                new.as_ref().map(|p| p.front),
                new.as_ref().map(|p| p.shown.iter().copied().collect::<Vec<_>>()).unwrap_or_default(),
                if new.as_ref().is_some_and(|p| p.preparing) { ", Margin placing a hosted window" } else { "" }
            ));
        }
        self.pip.borrow_mut().presence = new;
        self.pip_view_changed();
    }

    /// The items on screen now, each with its Margin window: shown in one the person sees, or a pane of its layout.
    fn on_screen_now(&self) -> BTreeMap<String, i64> {
        let mut out = self.shown_now();
        out.retain(|_, w| self.window_seen(*w));
        out
    }

    /// What's on screen changed (the shown items, the layouts, the items open: mod.rs `bump`): what came and left kept,
    /// read only (no port is read inside a state change), and looked at once the change is over, one look for every
    /// change before it. Nothing changed on screen (an edit that left it as it was): no look.
    pub(crate) fn pip_view_changed(&self) {
        let shown_all: BTreeSet<String> = self.shown_now().into_keys().collect();
        let now = self.on_screen_now();
        let gone = self
            .pip
            .borrow()
            .current
            .as_ref()
            .map(|p| p.item.clone())
            .filter(|i| self.read(|s| !s.open.contains_key(i)));
        {
            let mut p = self.pip.borrow_mut();
            let shown_before = std::mem::replace(&mut p.shown_all, shown_all);
            if now == p.on_screen && gone.is_none() {
                return;
            }
            let left: Vec<(String, i64)> =
                p.on_screen.iter().filter(|(i, _)| !now.contains_key(*i)).map(|(i, w)| (i.clone(), *w)).collect();
            let came: Vec<String> = now.keys().filter(|i| !p.on_screen.contains_key(*i)).cloned().collect();
            // (Came only as its window is seen again: shown there all along.)
            let back: Vec<String> = came.iter().filter(|i| shown_before.contains(*i)).cloned().collect();
            p.on_screen = now;
            // (Only what may matter is kept and looked at: an item that left while it plays a video; its item come
            // back or gone. Anything else changes nothing: no look, no task.)
            let videos: BTreeSet<&String> = p.videos.values().flatten().map(|(i, _)| i).collect();
            let left: Vec<(String, i64)> = left.into_iter().filter(|(i, _)| videos.contains(i)).collect();
            let current = p.current.as_ref().map(|c| c.item.clone());
            let came: Vec<String> = came.into_iter().filter(|i| current.as_ref() == Some(i)).collect();
            if left.is_empty() && came.is_empty() && gone.is_none() {
                return;
            }
            p.back.extend(back.into_iter().filter(|i| came.contains(i)));
            p.left.extend(left);
            p.came.extend(came);
            if p.look_due {
                return;
            }
            p.look_due = true;
        }
        let Some(c) = self.rc() else { return };
        self.exec.spawn(async move {
            let (left, came, back) = {
                let mut p = c.pip.borrow_mut();
                p.look_due = false;
                (std::mem::take(&mut p.left), std::mem::take(&mut p.came), std::mem::take(&mut p.back))
            };
            c.pip_look(left, came, back);
        });
    }

    /// The look: its item back on screen or gone ends it (one the person asked for where it was shown stays as they come
    /// back to Margin: `back`); a video item that left the screen starts it.
    fn pip_look(&self, left: Vec<(String, i64)>, came: BTreeSet<String>, back: BTreeSet<String>) {
        let on_screen = self.pip.borrow().on_screen.clone();
        if let Some(pip) = self.pip_now() {
            if self.open_item(&pip.item).is_none() {
                self.end_pip("its item closed", false);
            } else if came.contains(&pip.item)
                && on_screen.contains_key(&pip.item)
                && !(pip.manual && back.contains(&pip.item))
            {
                let why = if back.contains(&pip.item) {
                    "its item is seen again (back in Margin)"
                } else {
                    "its item is on screen again"
                };
                self.end_pip(why, false);
            }
        }
        if !self.auto_pip() {
            return;
        }
        // (Several left at once, a split left: the first that plays a video, in the items' order.)
        for (item, w) in left {
            if on_screen.contains_key(&item) || self.pip_now().is_some_and(|p| p.item == item) {
                continue;
            }
            if self.open_item(&item).is_none() || !matches!(self.target_of(&item), Some(Target::Web { .. })) {
                continue;
            }
            let Some((profile, tab)) = self.video_of(&item) else { continue };
            if self.ports.window(Some(w)).is_none() {
                continue;
            }
            if !self.window_seen(w) && self.shown_now().contains_key(&item) {
                self.note(format!("Picture in picture: {item} no longer seen: the person left Margin's window {w}"));
            }
            self.start_pip(w, &item, &profile, tab, false);
            break;
        }
    }

    /// The person's word for the item shown in window `window` (`pip.open`): its video in picture in picture; it
    /// shown there already: ended. False: no video plays there.
    pub(crate) fn pip_open(&self, window: Option<i64>) -> bool {
        let Some(w) = self.ports.window(window) else { return false };
        let Some(item) = self.shown_in(w) else { return false };
        if self.pip_now().is_some_and(|p| p.item == item) {
            self.end_pip("its word again", false);
            return true;
        }
        let Some((profile, tab)) = self.video_of(&item) else {
            self.ports.push(w, &json!({ "type": "toast", "text": "No video is playing here" }).to_string());
            return false;
        };
        self.start_pip(w, &item, &profile, tab, true);
        true
    }

    fn start_pip(&self, w: i64, item: &str, profile: &str, tab: Option<i64>, manual: bool) {
        if let Some(old) = self.pip_now() {
            // (The one before goes; its video goes on playing. In another Margin window: that window's page told.)
            self.stop_page(&old, false);
            self.note(format!("Picture in picture of {} ended: another video left the screen", old.item));
            if old.window != w
                && let Some(ow) = self.ports.window(Some(old.window))
            {
                self.ports.push(ow, r#"{"type":"pip","pip":null}"#);
            }
        }
        let pip = Pip {
            window: w,
            item: item.to_string(),
            profile: profile.to_string(),
            tab,
            tab_epoch: None,
            manual,
            state: Map::new(),
        };
        let started = self.ports.wall();
        {
            // (Its item coming on screen before it started isn't a coming back: a look still queued leaves it.)
            let mut p = self.pip.borrow_mut();
            p.came.remove(item);
            p.current = Some(pip.clone());
            p.flow = Flow { started, ..Flow::default() };
            p.strays.clear();
        }
        self.note(format!("Picture in picture: {item} in Margin's window {w}{}", if manual { " (asked)" } else { "" }));
        self.tell_pip(&pip);
        let Some(c) = self.rc() else { return };
        let payload = self.pip_payload(item, "start", tab);
        let mut payload = payload;
        payload.insert("fps".into(), json!(PIP_FPS));
        let (p, it) = (profile.to_string(), item.to_string());
        self.exec.spawn(async move {
            let mut answer = c.ask(&p, "hostPip", payload.clone()).await;
            // (Its copy not linked (its background starting again, slow under load: 40 s at a load of 49, 2026-12-05):
            // asked again once it links again, while it's still the one shown; its panel shows its title meanwhile.)
            if answer.error.as_deref().is_some_and(super::requests::link_went_down) && c.pip_wanted(&it) {
                let was = c.ports.link_epoch(&p);
                c.note(format!("Picture in picture of {it}: its copy not linked: asked again once it is"));
                while c.pip_wanted(&it) && !c.ports.link_epoch(&p).is_some_and(|e| Some(&e) != was.as_ref()) {
                    c.exec.changed().await;
                }
                if c.pip_wanted(&it) {
                    answer = c.ask(&p, "hostPip", c.pip_payload_again(&it, payload)).await;
                }
            }
            let ok = answer.result.as_ref().and_then(|r| json::flag(r.get("ok"))) == Some(true);
            // (The tab its copy started it in: known from now, in this link's epoch.)
            if ok && let Some(t) = answer.result.as_ref().and_then(|r| swift_int(r.get("tabId"))) {
                let epoch = c.ports.link_epoch(&p);
                if let Some(cur) = c.pip.borrow_mut().current.as_mut().filter(|cur| cur.item == it && cur.profile == p)
                {
                    cur.tab = Some(t);
                    cur.tab_epoch = epoch;
                }
            }
            if !ok && c.pip_now().is_some_and(|p| p.item == it) {
                let why = answer.result.as_ref().and_then(|r| json::string(r.get("why"))).map(str::to_string);
                let why = why.or(answer.error).unwrap_or_else(|| "no answer".into());
                c.end_pip(&format!("its page didn't start it ({why})"), false);
            }
        });
    }

    /// Whether the picture in picture for `item` is still the one shown (a start's wait for its copy).
    fn pip_wanted(&self, item: &str) -> bool {
        self.pip_now().is_some_and(|p| p.item == item)
    }

    /// A start asked again after its copy linked again: its tab as known now (a frame may have named it).
    fn pip_payload_again(&self, item: &str, mut payload: Object) -> Object {
        if let Some(tab) = self.pip_now().and_then(|p| p.tab) {
            payload.insert("tabId".into(), json!(tab));
        }
        payload.insert("itemId".into(), json!(item));
        payload
    }

    /// The window's page told what it is.
    fn tell_pip(&self, pip: &Pip) {
        let Some(w) = self.ports.window(Some(pip.window)) else { return };
        let v = self.item_value(&pip.item);
        let text = |k: &str| v.as_ref().and_then(|v| json::string(v.get(k))).unwrap_or("").to_string();
        let url = text("url");
        let host = url.split("://").nth(1).and_then(|r| r.split(['/', '?', '#']).next()).unwrap_or("");
        let host = host.rsplit('@').next().unwrap_or("").trim_start_matches("www.").to_string();
        let mut body = pip.state.clone();
        let page_title = json::string(body.get("title")).unwrap_or("").to_string();
        let title = if text("title").is_empty() { page_title } else { text("title") };
        body.insert("id".into(), json!(self.number(&pip.item)));
        body.insert("title".into(), json!(title.chars().take(140).collect::<String>()));
        body.insert("host".into(), json!(host.chars().take(100).collect::<String>()));
        body.insert("manual".into(), json!(pip.manual));
        self.ports.push(w, &json!({ "type": "pip", "pip": Value::Object(body) }).to_string());
    }

    /// Its page asked to stop (`pause`: its video paused first, as at its ✕).
    fn stop_page(&self, pip: &Pip, pause: bool) {
        let Some(c) = self.rc() else { return };
        let (p, item, tab) = (pip.profile.clone(), pip.item.clone(), pip.tab);
        self.exec.spawn(async move {
            for command in if pause { &["pause", "stop"][..] } else { &["stop"][..] } {
                let payload = c.pip_payload(&item, command, tab);
                c.ask(&p, "hostPip", payload).await;
            }
        });
    }

    /// Ended (`why` for the log): its page stopped (`pause`: its video paused), its window's page told.
    pub(crate) fn end_pip(&self, why: &str, pause: bool) {
        let Some(pip) = self.pip.borrow_mut().current.take() else { return };
        let flow = std::mem::take(&mut self.pip.borrow_mut().flow);
        // (Its page is told to stop now: its frames still on their way aren't a stray's.)
        if let Some(tab) = pip.tab {
            self.pip.borrow_mut().strays.insert((pip.profile.clone(), tab));
        }
        let now = self.ports.wall();
        let frames = if flow.frames == 0 {
            "no frame came".to_string()
        } else {
            let gaps = match flow.gaps {
                0 => String::new(),
                n => format!(", {n} gap(s) over {GAP_SAID} s, the longest {:.1} s", flow.longest),
            };
            format!("{} frame(s) in {:.1} s{gaps}", flow.frames, (now - flow.started).max(0.0))
        };
        self.note(format!("Picture in picture of {} ended: {why} ({frames})", pip.item));
        self.stop_page(&pip, pause);
        if let Some(w) = self.ports.window(Some(pip.window)) {
            self.ports.push(w, r#"{"type":"pip","pip":null}"#);
        }
    }

    /// A Margin window closed: its picture in picture with it.
    pub(crate) fn pip_window_closed(&self, window: i64) {
        if self.pip_now().is_some_and(|p| p.window == window) {
            self.end_pip("its Margin window closed", false);
        }
    }

    /// A `hostPip` request's payload: the item, the command, the tab known (a hint the copy takes only when it shows
    /// the item's address) and the item's address (the copy finds the tab by it when its own tags are gone: its
    /// background started again, every tab with a new id: background/hosted.ts `pip`).
    fn pip_payload(&self, item: &str, command: &str, tab: Option<i64>) -> Object {
        let mut payload = object(json!({ "itemId": item, "command": command }));
        if let Some(tab) = tab {
            payload.insert("tabId".into(), json!(tab));
        }
        if let Some(url) = self.item_url(item).filter(|u| u.len() <= 8192) {
            payload.insert("url".into(), json!(url));
        }
        payload
    }

    /// Whether a copy's push is the one picture in picture runs for: its profile, and its item; its tab the one known,
    /// or learnt from it while the tab is only a hint or was known in an earlier epoch of that copy's link (its
    /// background started again: its page goes on sending, from a tab with a new id). Pushes for no picture in picture
    /// running (its page not stopped: a copy started again meanwhile): that page told to stop, once.
    fn pip_for(&self, profile: &str, msg: &Object) -> Option<Pip> {
        let item = json::string(msg.get("itemId"))?;
        let tab = swift_int(msg.get("tabId"));
        let Some(mut pip) = self.pip_now().filter(|p| p.profile == profile && p.item == item) else {
            self.pip_stray(profile, item, tab);
            return None;
        };
        if tab.is_none() || pip.tab == tab {
            return Some(pip);
        }
        let epoch = self.ports.link_epoch(profile);
        if pip.tab_epoch.is_some() && pip.tab_epoch == epoch {
            return None;
        }
        if pip.tab_epoch.is_some() {
            self.note(format!(
                "Picture in picture of {item}: its page's tab now {} (its copy started again since: {:?} before)",
                tab.unwrap_or(0),
                pip.tab
            ));
        }
        pip.tab = tab;
        pip.tab_epoch = epoch;
        if let Some(cur) = self.pip.borrow_mut().current.as_mut() {
            cur.tab = pip.tab;
            cur.tab_epoch = pip.tab_epoch.clone();
        }
        Some(pip)
    }

    /// A page sending for no picture in picture running: told to stop, once a tab (each start clears the list).
    fn pip_stray(&self, profile: &str, item: &str, tab: Option<i64>) {
        let Some(tab) = tab else { return };
        if !self.pip.borrow_mut().strays.insert((profile.to_string(), tab)) {
            return;
        }
        self.note(format!("Picture in picture: {item}'s page in tab {tab} sends for none running: told to stop"));
        let Some(c) = self.rc() else { return };
        let mut payload = object(json!({ "itemId": item, "command": "stop", "tabId": tab }));
        if let Some(url) = self.item_url(item).filter(|u| u.len() <= 8192) {
            payload.insert("url".into(), json!(url));
        }
        let p = profile.to_string();
        self.exec.spawn(async move {
            c.ask(&p, "hostPip", payload).await;
        });
    }

    /// A frame from its page (the copy's `pipFrame`): checked and passed to its window's page as it is (never kept).
    pub(crate) fn pip_frame(&self, profile: &str, msg: &Object) {
        let Some(pip) = self.pip_for(profile, msg) else { return };
        let Some(data) = json::string(msg.get("data")) else { return };
        let b64 = |b: u8| b.is_ascii_alphanumeric() || b == b'+' || b == b'/' || b == b'=';
        if data.is_empty() || data.len() > FRAME_MAX || !data.bytes().all(b64) {
            return;
        }
        let codec = json::string(msg.get("codec")).unwrap_or("");
        let side = |k: &str| swift_int(msg.get(k)).filter(|n| (2..=4096).contains(n));
        let (Some(width), Some(height)) = (side("width"), side("height")) else { return };
        if !CODECS.contains(&codec) {
            return;
        }
        let Some(w) = self.ports.window(Some(pip.window)) else { return };
        let key = json::flag(msg.get("key")) == Some(true);
        let ts = json::num(msg.get("ts")).filter(|t| t.is_finite()).unwrap_or(0.0).round();
        let seq = swift_int(msg.get("seq")).unwrap_or(0);
        let body = json!({ "type": "pipFrame", "key": key, "ts": ts, "seq": seq, "width": width, "height": height, "codec": codec, "data": data });
        self.ports.push(w, &body.to_string());
        self.pip_flow(&pip, msg);
    }

    /// A frame passed on: its first, or the one after a gap over [`GAP_SAID`] while its video plays, said in the log with
    /// how it came (its page's `flow` stamps and the copy's: content/pip.ts PipFlow), so a stall says which hop held it.
    fn pip_flow(&self, pip: &Pip, msg: &Object) {
        let now = self.ports.wall();
        let (first, gap, started) = {
            let mut p = self.pip.borrow_mut();
            let f = &mut p.flow;
            f.frames += 1;
            let gap = f.last.replace(now).map(|l| now - l);
            let playing = json::flag(pip.state.get("playing")) != Some(false);
            let gap = gap.filter(|g| *g >= GAP_SAID && playing);
            if let Some(g) = gap {
                f.gaps += 1;
                f.longest = f.longest.max(g);
            }
            (f.frames == 1, gap, f.started)
        };
        if !first && gap.is_none() {
            return;
        }
        let hops = json::object(msg.get("flow")).map(|f| {
            let ms = |k: &str| json::num(f.get(k)).filter(|n| n.is_finite());
            let (at, copy_at) = (ms("at"), ms("copyAt"));
            let hop = |a: Option<f64>, b: Option<f64>| match (a, b) {
                (Some(a), Some(b)) => format!("{} ms", (b - a).round() as i64),
                _ => "?".into(),
            };
            format!(
                " (its page read it {} ms after the one before, by {}, its tab {}; the chunk before waited {} ms for its \
                 copy; page to copy {}, copy to Margin {})",
                ms("gap").unwrap_or(0.0).round() as i64,
                json::string(f.get("by")).unwrap_or("?"),
                if json::flag(f.get("hidden")) == Some(true) { "hidden" } else { "shown" },
                ms("waited").unwrap_or(0.0).round() as i64,
                hop(at, copy_at),
                hop(copy_at, Some(now * 1000.0)),
            )
        });
        let hops = hops.unwrap_or_default();
        if first {
            self.note(format!(
                "Picture in picture of {}: its first frame {} ms after its start{hops}",
                pip.item,
                ((now - started) * 1000.0).round() as i64
            ));
        } else if let Some(g) = gap {
            self.note(format!("Picture in picture of {}: no frame for {g:.1} s{hops}", pip.item));
        }
    }

    /// What its page says of its video (the copy's `pipState`): its window's page told; no video there any more: ended.
    pub(crate) fn pip_state(&self, profile: &str, msg: &Object) {
        let Some(mut pip) = self.pip_for(profile, msg) else { return };
        let flag = |k: &str| json::flag(msg.get(k)) == Some(true);
        let num = |k: &str| json::num(msg.get(k)).filter(|n| n.is_finite() && *n >= 0.0 && *n < 1e9);
        let unavailable =
            json::string(msg.get("unavailable")).filter(|u| ["protected", "unsupported", "gone"].contains(u));
        if unavailable == Some("gone") {
            return self.end_pip("no video in its page any more", false);
        }
        let aspect = num("aspect").filter(|a| (0.2..=5.0).contains(a)).unwrap_or(16.0 / 9.0);
        let title = json::string(msg.get("title")).unwrap_or("").chars().take(140).collect::<String>();
        let state = object(json!({
            "playing": flag("playing"), "ended": flag("ended"), "muted": flag("muted"), "time": num("time").unwrap_or(0.0),
            "rate": num("rate").filter(|r| (0.25..=4.0).contains(r)).unwrap_or(1.0),
            "duration": num("duration"), "aspect": aspect, "unavailable": unavailable, "title": title,
        }));
        if state == pip.state {
            return;
        }
        // (Played again: its frames' gap counted from now, not from before it paused.)
        if json::flag(state.get("playing")) == Some(true) && json::flag(pip.state.get("playing")) == Some(false) {
            let now = self.ports.wall();
            let mut p = self.pip.borrow_mut();
            if p.flow.last.is_some() {
                p.flow.last = Some(now);
            }
        }
        pip.state = state;
        if let Some(cur) = self.pip.borrow_mut().current.as_mut() {
            cur.state = pip.state.clone();
        }
        self.tell_pip(&pip);
    }

    /// A press on it in its window (`pip.*`, ui.rs). False: not one, or no picture in picture there.
    pub(crate) fn pip_press(&self, window: Option<i64>, kind: &str, payload: &Object) -> bool {
        if kind == "pip.open" {
            return self.pip_open(window);
        }
        let Some(pip) = self.pip_now() else { return false };
        if window.is_some_and(|w| w != pip.window) {
            return false;
        }
        match kind {
            "pip.close" => self.end_pip("its close", true),
            "pip.back" => {
                // (Its item shown in that window: the look ends it as it comes on screen. The person away from Margin:
                // Margin brought in front too, so its window is seen again.)
                self.perform("activateTab", object(json!({ "windowId": pip.window, "tabId": pip.item })));
                if !self.window_seen(pip.window) {
                    self.ports.activate_margin();
                }
            }
            _ => {
                let Some(command) = kind.strip_prefix("pip.").filter(|c| COMMANDS.contains(c)) else { return false };
                let mut payload_out = self.pip_payload(&pip.item, command, pip.tab);
                match command {
                    "rate" => {
                        let Some(rate) = json::num(payload.get("arg")).filter(|r| (0.25..=4.0).contains(r)) else {
                            return false;
                        };
                        payload_out.insert("arg".into(), json!(rate));
                    }
                    "seek" | "skip" => {
                        let Some(n) = json::num(payload.get("arg")).filter(|n| n.is_finite() && n.abs() < 1e9) else {
                            return false;
                        };
                        payload_out.insert("arg".into(), json!(n));
                    }
                    "size" => {
                        let side = |k: &str| json::num(payload.get(k)).filter(|n| (16.0..=4096.0).contains(n));
                        let (Some(w), Some(h)) = (side("width"), side("height")) else { return false };
                        payload_out.insert("arg".into(), json!({ "width": w.round(), "height": h.round() }));
                    }
                    _ => {}
                }
                let Some(c) = self.rc() else { return false };
                let p = pip.profile.clone();
                self.exec.spawn(async move {
                    c.ask(&p, "hostPip", payload_out).await;
                });
            }
        }
        true
    }
}
