//! The copies' links in `--hosted` (docs/HOSTED-WINDOWS-CHROMIUM.md §11 step 6c): margin-core's `LinkHub` (the
//! copies' WebSockets and Chrome's and Edge's relays, sans IO), joined to the session as the Mac's ShellHostedLinks
//! joins it: a copy's hello is the session's `linked`, the session's `Ask` a request on that profile's link and its
//! reply the command's answer (`{ result, error }`), its `Cancel` the request's cancel, a copy's push the session's
//! `copy_message`. OS-neutral: the bytes and the connections are the caller's (win32.rs: tcp.rs, pipe.rs).

use std::collections::BTreeMap;

use margin_core::link::{Level, LinkError, Timing};
use margin_core::link_hub::{HubOut, LinkHub, Which};
use margin_core::protocol::{AppMessage, Hello, LinkMessage};
use serde_json::{Map, Value, json};

pub type ConnId = u64;

/// What the caller does, in order.
#[derive(Clone, Debug, PartialEq)]
pub enum LinkDo {
    /// These bytes on that connection.
    Write {
        which: Which,
        conn: ConnId,
        bytes: Vec<u8>,
    },
    /// Close that connection.
    End {
        which: Which,
        conn: ConnId,
    },
    /// A copy said hello: the session's `linked`.
    Linked {
        browser: String,
        profile: String,
    },
    /// The session's command answered.
    Answer {
        command: u64,
        value: Value,
    },
    /// A copy's push for the session (`copy_message`): its browser and profile, its window, the push's JSON.
    Push {
        browser: String,
        profile: String,
        window: Option<i64>,
        msg: Vec<u8>,
    },
    Log {
        warn: bool,
        text: String,
    },
}

/// The links, and the session's asks under way on them.
pub struct Links {
    hub: LinkHub,
    /// The links that said hello, by connection.
    up: BTreeMap<ConnId, Hello>,
    /// The session's asks by their command's id: the link and the request's id there; and back.
    asks: BTreeMap<u64, (ConnId, i64)>,
    requests: BTreeMap<(ConnId, i64), u64>,
    /// What each copy's windows were last told of `drawn`, by connection (only a change is said again).
    drawn: BTreeMap<ConnId, BTreeMap<i64, bool>>,
}

/// A command's answer when the profile has no link (the Mac's words: the session waits for its `linked`).
pub fn not_linked() -> Value {
    json!({ "result": null, "error": "not linked" })
}

/// A copy's reply as the session reads it: its result, or why none (the Mac's `request`: `ok` true, else its error,
/// at most 160 characters).
pub fn answer_of(reply: Result<&Map<String, Value>, LinkError>) -> Value {
    match reply {
        Ok(r) if r.get("ok").and_then(Value::as_bool) == Some(true) => {
            json!({ "result": r.get("result").filter(|v| v.is_object()).cloned().unwrap_or(json!({})), "error": null })
        }
        Ok(r) => {
            let why: String = r.get("error").and_then(Value::as_str).unwrap_or("refused").chars().take(160).collect();
            json!({ "result": null, "error": why })
        }
        Err(e) => json!({ "result": null, "error": match e {
            LinkError::Down => "down",
            LinkError::Lost => "lost",
            LinkError::NotJson => "notJSON",
        } }),
    }
}

impl Links {
    /// `version`: the app's; `wall`: the wall clock's seconds less the caller's clock's (the links' `at` stamps).
    pub fn new(version: &str, wall: f64) -> Self {
        let mut hub = LinkHub::new(Timing::default(), version);
        // (Margin holds its own keys in the windows it draws, its hot keys from its own settings, as the Mac's: the
        // copies' page listeners stand aside there, and their own cycling of their own tabs never runs: the welcome
        // says so.)
        hub.link_mut().set_own_keys(true);
        Self::with_hub(hub, wall)
    }

    /// Over a hub made by the caller (the tests' secrets).
    pub fn with_hub(mut hub: LinkHub, wall: f64) -> Self {
        hub.set_wall_offset(wall);
        Links { hub, up: BTreeMap::new(), asks: BTreeMap::new(), requests: BTreeMap::new(), drawn: BTreeMap::new() }
    }

    pub fn next_deadline(&self) -> Option<f64> {
        self.hub.next_deadline()
    }

    /// The link of a profile that said hello (the latest, if it linked again before the old one ended).
    fn conn_of(&self, profile: &str) -> Option<ConnId> {
        self.up.iter().rev().find(|(_, h)| h.profile == profile).map(|(c, _)| *c)
    }

    /// The profiles linked now, of a browser.
    pub fn profiles(&self, browser: &str) -> Vec<String> {
        let mut p: Vec<String> = self.up.values().filter(|h| h.browser == browser).map(|h| h.profile.clone()).collect();
        p.sort();
        p.dedup();
        p
    }

    /// A linked profile's link epoch (its hello's).
    pub fn epoch(&self, profile: &str) -> Option<String> {
        self.conn_of(profile).and_then(|c| self.up.get(&c)).map(|h| h.epoch.clone())
    }

    /// A linked profile's browser's main process (its hello's pid: the relay's, which knows it).
    pub fn pid(&self, profile: &str) -> Option<u32> {
        self.conn_of(profile).and_then(|c| self.up.get(&c)).and_then(|h| h.pid).and_then(|p| u32::try_from(p).ok())
    }

    /// How long its oldest request has waited unacked (for feedback only).
    pub fn slow(&self, profile: &str, now: f64) -> Option<f64> {
        self.conn_of(profile).and_then(|c| self.hub.slow(c, now))
    }

    // ---- what the transport says ----

    pub fn listening(&mut self, port: Option<u16>, now: f64) -> Vec<LinkDo> {
        let out = self.hub.listening(port, now);
        self.carry(out)
    }
    pub fn tcp_accept(&mut self, conn: ConnId, now: f64) -> Vec<LinkDo> {
        let out = self.hub.tcp_accept(conn, now);
        self.carry(out)
    }
    pub fn tcp_bytes(&mut self, conn: ConnId, bytes: &[u8], now: f64) -> Vec<LinkDo> {
        let out = self.hub.tcp_bytes(conn, bytes, now);
        self.carry(out)
    }
    pub fn tcp_ended(&mut self, conn: ConnId, error: Option<&str>, now: f64) -> Vec<LinkDo> {
        let out = self.hub.tcp_ended(conn, error, now);
        self.carry(out)
    }
    pub fn relay_open(&mut self, conn: ConnId) {
        self.hub.relay_open(conn);
    }
    pub fn relay_bytes(&mut self, conn: ConnId, bytes: &[u8], now: f64) -> Vec<LinkDo> {
        let out = self.hub.relay_bytes(conn, bytes, now);
        self.carry(out)
    }
    pub fn relay_ended(&mut self, conn: ConnId) {
        self.hub.relay_ended(conn);
    }
    pub fn tick(&mut self, now: f64) -> Vec<LinkDo> {
        let out = self.hub.tick(now);
        self.carry(out)
    }
    /// Margin quits: the relays closed, every link told `bye`.
    pub fn stop(&mut self, why: &str, now: f64) -> Vec<LinkDo> {
        let out = self.hub.stop(why, now);
        self.carry(out)
    }

    // ---- what the session asks ----

    /// The session's `Ask` (its command `command`): a request on the profile's link, answered when its reply comes;
    /// with no link, answered now.
    pub fn ask(
        &mut self,
        command: u64,
        profile: &str,
        kind: &str,
        payload: Map<String, Value>,
        now: f64,
    ) -> Vec<LinkDo> {
        let Some(conn) = self.conn_of(profile) else {
            return vec![LinkDo::Answer { command, value: not_linked() }];
        };
        match self.hub.request(conn, kind, payload, None, now) {
            (Ok(id), out) => {
                self.asks.insert(command, (conn, id));
                self.requests.insert((conn, id), command);
                self.carry(out)
            }
            (Err(e), out) => {
                let mut done = self.carry(out);
                done.push(LinkDo::Answer { command, value: answer_of(Err(e)) });
                done
            }
        }
    }

    /// A window its copy made for Margin closed by that copy (`closeWindow`, its answer not waited for); `keep_tabs`:
    /// Margin quitting, an item's popup's tabs moved into a normal window first, never closed with their pages.
    pub fn close_window(&mut self, profile: &str, window_id: i64, keep_tabs: bool, now: f64) -> Vec<LinkDo> {
        let Some(conn) = self.conn_of(profile) else { return Vec::new() };
        let mut payload = Map::new();
        payload.insert("windowId".into(), json!(window_id));
        if keep_tabs {
            payload.insert("keepTabs".into(), json!(true));
        }
        let (_, out) = self.hub.request(conn, "closeWindow", payload, None, now);
        self.carry(out)
    }

    /// The session's `Cancel` of its ask `command`: no longer waited for, the copy told.
    pub fn cancel(&mut self, command: u64) -> Vec<LinkDo> {
        let Some((conn, id)) = self.asks.remove(&command) else { return Vec::new() };
        self.requests.remove(&(conn, id));
        let (_, out) = self.hub.cancel(conn, id);
        self.carry(out)
    }

    /// Each copy told which of its windows Margin draws (`drawn`: the Mac's Shell `tellDrawn`), once its state is here:
    /// `hosted(browser, profile)` the windows Margin hosts of it (margin-core session `drawn_windows`), every other it
    /// lists the person's own, never drawn (no Margin keys, no Margin UI there); only a change said (core session/route.rs
    /// `drawn`).
    pub fn tell_drawn(&mut self, hosted: &dyn Fn(&str, &str) -> Vec<i64>, now: f64) -> Vec<LinkDo> {
        let mut done = Vec::new();
        let up: Vec<(ConnId, Hello)> = self.up.iter().map(|(c, h)| (*c, h.clone())).collect();
        for (conn, hello) in up {
            let Some(m) = self.hub.mirror(conn).filter(|m| m.has_state()) else { continue };
            let windows: Vec<i64> =
                m.windows().iter().filter_map(|w| w.get("windowId").and_then(Value::as_i64)).collect();
            let ours = hosted(&hello.browser, &hello.profile);
            let changes = margin_core::session::route::drawn(&ours, &windows, self.drawn.entry(conn).or_default());
            for (window_id, on) in changes {
                let message = AppMessage::Drawn { epoch: hello.epoch.clone(), window_id, on };
                let (_, out) = self.hub.send(conn, &message, now);
                done.extend(self.carry(out));
            }
        }
        done
    }

    /// Every copy linked now: its browser and profile.
    pub fn linked(&self) -> Vec<(String, String)> {
        self.up.values().map(|h| (h.browser.clone(), h.profile.clone())).collect()
    }

    fn carry(&mut self, out: Vec<HubOut>) -> Vec<LinkDo> {
        let mut done = Vec::with_capacity(out.len());
        for o in out {
            match o {
                HubOut::Write { which, conn, bytes } => done.push(LinkDo::Write { which, conn, bytes }),
                HubOut::End { which, conn } => done.push(LinkDo::End { which, conn }),
                HubOut::Up { conn, hello } => {
                    done.push(LinkDo::Log {
                        warn: false,
                        text: format!("linked: {}:{}", hello.browser, hello.profile),
                    });
                    // (A browser process no connector named: trusted, said: margin-core's `unheard_pid`.)
                    let key = format!("{}:{}", hello.browser, hello.profile);
                    if let Some(text) =
                        margin_core::link_hub::unheard_pid(&key, &hello, |pid| self.hub.relays().heard_pid(pid))
                    {
                        done.push(LinkDo::Log { warn: true, text });
                    }
                    done.push(LinkDo::Linked { browser: hello.browser.clone(), profile: hello.profile.clone() });
                    self.up.insert(conn, hello);
                }
                // (Its line is the hub's own.)
                HubOut::Down { conn, .. } => {
                    self.up.remove(&conn);
                    self.drawn.remove(&conn);
                }
                HubOut::Answer { conn, id, answer } => {
                    if let Some(command) = self.requests.remove(&(conn, id)) {
                        self.asks.remove(&command);
                        done.push(LinkDo::Answer { command, value: answer_of(answer.as_ref().map_err(|e| *e)) });
                    }
                }
                HubOut::Received { conn, message: LinkMessage::Push { window_id, msg, .. }, .. } => {
                    if let Some(h) = self.up.get(&conn) {
                        done.push(LinkDo::Push {
                            browser: h.browser.clone(),
                            profile: h.profile.clone(),
                            window: window_id,
                            msg: Value::Object(msg).to_string().into_bytes(),
                        });
                    }
                }
                HubOut::Log { level, text } => done.push(LinkDo::Log { warn: level == Level::Warn, text }),
                HubOut::Refused { name, why } => {
                    done.push(LinkDo::Log { warn: true, text: format!("{name} not passed on: {why}") })
                }
                // (The copies' state, themes and other messages: the app owns the library here, none read yet.
                // Safari's dispatch, its note and appUp: the Mac's. A copy newer than this app: logged by the hub, and
                // Windows' Margin has no updates of its own to look for.)
                HubOut::Received { .. }
                | HubOut::Newer { .. }
                | HubOut::State { .. }
                | HubOut::Theme { .. }
                | HubOut::ThemeRefused { .. }
                | HubOut::Safari { .. }
                | HubOut::Note(_)
                | HubOut::AppUpDue => {}
            }
        }
        done
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use margin_core::socket::SocketLink;

    const TOKEN: &str = "t0k3n";

    fn links() -> Links {
        let link = SocketLink::with_secrets(Timing::default(), "1.2", TOKEN.into(), "k3y".into());
        Links::with_hub(LinkHub::with_link(link, "1.2"), 0.0)
    }

    /// A text frame as a client sends it (masked).
    fn frame(v: Value) -> Vec<u8> {
        let payload = v.to_string().into_bytes();
        let mask = [1u8, 2, 3, 4];
        let mut f = vec![0x81];
        match payload.len() {
            n if n < 126 => f.push(0x80 | n as u8),
            n => {
                f.push(0x80 | 126);
                f.extend_from_slice(&(n as u16).to_be_bytes());
            }
        }
        f.extend_from_slice(&mask);
        f.extend(payload.iter().enumerate().map(|(i, b)| b ^ mask[i % 4]));
        f
    }

    /// A Chromium copy's link opened on `conn` and its hello said.
    fn linked(l: &mut Links, conn: ConnId, profile: &str) -> Vec<LinkDo> {
        linked_saying(l, conn, json!({"k":"hello","v":2,"epoch":"e1","profile":profile,"browser":"edge","owner":true}))
    }

    /// A Chromium copy's link opened on `conn`, `hello` its hello.
    fn linked_saying(l: &mut Links, conn: ConnId, hello: Value) -> Vec<LinkDo> {
        l.listening(Some(5555), 0.0);
        l.tcp_accept(conn, 0.0);
        let upgrade = format!(
            "GET /?t={TOKEN} HTTP/1.1\r\nHost: 127.0.0.1:5555\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nOrigin: chrome-extension://njeebbcmlenfopaecfbphgcfihbdmkec\r\n\r\n"
        );
        l.tcp_bytes(conn, upgrade.as_bytes(), 0.0);
        l.tcp_bytes(conn, &frame(hello), 0.1)
    }

    fn answers(out: &[LinkDo]) -> Vec<(u64, Value)> {
        out.iter()
            .filter_map(|d| match d {
                LinkDo::Answer { command, value } => Some((*command, value.clone())),
                _ => None,
            })
            .collect()
    }

    /// A copy's hello naming browser process `pid`.
    fn linked_with_pid(l: &mut Links, conn: ConnId, pid: i64) -> Vec<LinkDo> {
        let hello = json!({"k":"hello","v":2,"epoch":"e1","profile":"p-abc","browser":"edge","owner":true,"pid":pid});
        linked_saying(l, conn, hello)
    }

    fn unheard_said(out: &[LinkDo]) -> bool {
        out.iter().any(|d| matches!(d, LinkDo::Log { warn: true, text } if text.contains("no connector has named")))
    }

    #[test]
    fn a_hello_naming_a_browser_process_no_connector_named_is_trusted_and_said() {
        let mut l = links();
        let out = linked_with_pid(&mut l, 1, 77);
        assert!(unheard_said(&out), "said: {out:?}");
        assert!(out.contains(&LinkDo::Linked { browser: "edge".into(), profile: "p-abc".into() }), "trusted");
        // (Named by a connector's relay first: nothing said.)
        let mut l = links();
        l.relay_open(9);
        let relay = json!({"k":"relay","v":1,"version":"7","pid":77,"browser":"edge","waited":1});
        l.relay_bytes(9, format!("{relay}\n").as_bytes(), 0.0);
        let out = linked_with_pid(&mut l, 1, 77);
        assert!(!unheard_said(&out), "{out:?}");
    }

    #[test]
    fn margin_holds_its_own_keys_where_it_draws_the_welcome_says_so() {
        // (As the Mac's: the copies' page listeners stand aside in the windows Margin draws; its hot keys run there.)
        assert!(Links::new("1.2", 0.0).hub.link().link().owns_keys());
    }

    #[test]
    fn a_copys_hello_is_the_sessions_linked_and_its_profile_known() {
        let mut l = links();
        let out = linked(&mut l, 1, "p-abc");
        assert!(out.contains(&LinkDo::Linked { browser: "edge".into(), profile: "p-abc".into() }), "{out:?}");
        assert_eq!(l.profiles("edge"), vec!["p-abc".to_string()]);
        assert!(l.profiles("chrome").is_empty());
        assert_eq!(l.epoch("p-abc").as_deref(), Some("e1"));
        assert_eq!(l.epoch("p-other"), None);
    }

    #[test]
    fn an_ask_is_a_request_on_its_profiles_link_answered_by_its_reply() {
        let mut l = links();
        linked(&mut l, 1, "p-abc");
        let out = l.ask(7, "p-abc", "newWindow", Map::new(), 1.0);
        assert!(out.iter().any(|d| matches!(d, LinkDo::Write { which: Which::Tcp, conn: 1, .. })), "{out:?}");
        assert!(answers(&out).is_empty(), "answered by its reply, not now");
        let out = l.tcp_bytes(1, &frame(json!({"k":"reply","id":1,"ok":true,"result":{"windowId":42}})), 1.2);
        assert_eq!(answers(&out), vec![(7, json!({ "result": { "windowId": 42 }, "error": null }))]);
        // (A refusal: its words.)
        l.ask(8, "p-abc", "hostShow", Map::new(), 2.0);
        let out = l.tcp_bytes(1, &frame(json!({"k":"reply","id":2,"ok":false,"error":"no such tab"})), 2.1);
        assert_eq!(answers(&out), vec![(8, json!({ "result": null, "error": "no such tab" }))]);
    }

    #[test]
    fn an_ask_with_no_link_is_answered_at_once_and_a_cancelled_one_never() {
        let mut l = links();
        assert_eq!(answers(&l.ask(1, "p-none", "hostShow", Map::new(), 0.0)), vec![(1, not_linked())]);
        linked(&mut l, 1, "p-abc");
        l.ask(2, "p-abc", "hostShow", Map::new(), 1.0);
        let out = l.cancel(2);
        assert!(out.iter().any(|d| matches!(d, LinkDo::Write { conn: 1, .. })), "the copy told");
        let out = l.tcp_bytes(1, &frame(json!({"k":"reply","id":1,"ok":true,"result":{}})), 1.5);
        assert!(answers(&out).is_empty(), "a cancelled ask's late reply: left");
        assert!(l.cancel(2).is_empty(), "cancelled once");
    }

    #[test]
    fn an_ask_whose_link_goes_down_is_answered_down_and_the_profile_no_longer_linked() {
        let mut l = links();
        linked(&mut l, 1, "p-abc");
        l.ask(3, "p-abc", "hostShow", Map::new(), 1.0);
        let out = l.tcp_ended(1, None, 2.0);
        assert_eq!(answers(&out), vec![(3, json!({ "result": null, "error": "down" }))], "{out:?}");
        assert!(l.profiles("edge").is_empty());
        assert_eq!(answers(&l.ask(4, "p-abc", "hostShow", Map::new(), 3.0)), vec![(4, not_linked())]);
    }

    #[test]
    fn a_copys_push_goes_to_the_session_with_its_browser_profile_and_window() {
        let mut l = links();
        linked(&mut l, 1, "p-abc");
        let push = json!({"k":"push","epoch":"e1","windowId":3,"msg":{"type":"loading","tabIds":[1]}});
        let out = l.tcp_bytes(1, &frame(push), 1.0);
        let pushed: Vec<&LinkDo> = out.iter().filter(|d| matches!(d, LinkDo::Push { .. })).collect();
        match pushed.as_slice() {
            [LinkDo::Push { browser, profile, window, msg }] => {
                assert_eq!((browser.as_str(), profile.as_str(), *window), ("edge", "p-abc", Some(3)));
                let v: Value = serde_json::from_slice(msg).unwrap_or_default();
                assert_eq!(v, json!({"type":"loading","tabIds":[1]}));
            }
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn a_window_its_copy_made_closed_by_that_copy_its_answer_not_waited_for() {
        let mut l = links();
        linked(&mut l, 1, "p-abc");
        let out = l.close_window("p-abc", 91, false, 1.0);
        assert!(out.iter().any(|d| matches!(d, LinkDo::Write { which: Which::Tcp, conn: 1, .. })), "{out:?}");
        assert!(answers(&out).is_empty());
        let out = l.tcp_bytes(1, &frame(json!({"k":"reply","id":1,"ok":true,"result":{}})), 1.2);
        assert!(answers(&out).is_empty(), "no command waits for it");
        assert!(l.close_window("p-none", 91, false, 1.0).is_empty(), "no link: nothing");
        // Margin quitting: an item's popup's tabs kept (its copy moves them into a normal window: hosted.ts `popupOut`).
        let sent = |out: &[LinkDo]| {
            out.iter()
                .filter_map(|d| match d {
                    LinkDo::Write { bytes, .. } => Some(String::from_utf8_lossy(bytes).into_owned()),
                    _ => None,
                })
                .collect::<String>()
        };
        assert!(sent(&l.close_window("p-abc", 92, true, 2.0)).contains(r#""keepTabs":true"#));
        assert!(!sent(&l.close_window("p-abc", 93, false, 2.0)).contains("keepTabs"), "a row's close: closed");
    }

    // Which of a copy's windows Margin draws (`drawn`, docs/PROTOCOL.md; the extension's guard, 2026-12-01): once
    // its state is here, each window it lists told once, Margin's own (`hosted`) drawn, the person's own not; then only
    // a change (margin-core session/route.rs `drawn`).
    #[test]
    fn a_copy_told_which_of_its_windows_margin_draws_once_its_state_is_here_then_only_changes() {
        let mut l = links();
        linked(&mut l, 1, "p-abc");
        let sent = |out: &[LinkDo]| -> Vec<Value> {
            out.iter()
                .filter_map(|d| match d {
                    LinkDo::Write { bytes, .. } => {
                        let text = String::from_utf8_lossy(bytes).into_owned();
                        let start = text.find('{')?;
                        serde_json::from_str::<Value>(&text[start..]).ok().filter(|v| v["k"] == "drawn")
                    }
                    _ => None,
                })
                .collect()
        };
        let hosted = |b: &str, p: &str| if (b, p) == ("edge", "p-abc") { vec![5] } else { Vec::new() };
        assert!(sent(&l.tell_drawn(&hosted, 1.0)).is_empty(), "no state yet: nothing said");
        let snapshot =
            json!({"k":"snapshot","epoch":"e1","seq":1,"state":{},"windows":[{"windowId":5},{"windowId":6}]});
        l.tcp_bytes(1, &frame(snapshot), 1.1);
        let told = sent(&l.tell_drawn(&hosted, 1.2));
        let pairs: Vec<(i64, bool)> =
            told.iter().map(|m| (m["windowId"].as_i64().unwrap_or(0), m["on"] == true)).collect();
        assert_eq!(pairs, [(5, true), (6, false)], "Margin's own drawn, the person's not");
        assert!(sent(&l.tell_drawn(&hosted, 1.3)).is_empty(), "no change: nothing said");
        let both = |_: &str, _: &str| vec![5, 6];
        let told = sent(&l.tell_drawn(&both, 1.4));
        assert_eq!(told.len(), 1);
        assert_eq!((told[0]["windowId"].as_i64(), told[0]["on"].clone()), (Some(6), json!(true)));
    }
}
