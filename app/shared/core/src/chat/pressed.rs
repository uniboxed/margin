//! A press of a saved sequence. The same machine as a talk (including confirmations, result ids and Undo),
//! in memory only. There is no way in here to start a provider, even with Ask switched off.
use super::*;
use crate::chat::add_ons::{current, present};
use crate::chat::world::Theme;
use crate::library::{Library, add_ons};

// A closed window may never acknowledge its last request. Drop an abandoned press after three minutes.
const IDLE_MS: f64 = 180_000.;

pub(crate) struct Press {
    run: String,
    window: i64,
    at: f64,
    row: Value,
    machine: Machine,
    waiting: Option<String>,
    skipped: Option<String>,
}

impl Press {
    fn busy(&self) -> bool {
        self.machine.now.is_some() || self.machine.doing.is_some()
    }

    fn output(&mut self, out: Outs) -> Value {
        let mut answer = json!({"run":self.run, "busy":self.busy(), "undo": self.machine.can_undo(1)});
        for o in out {
            if let Some(key) = o["do"].as_str() {
                self.waiting = Some(key.into());
                answer["do"] = o;
            } else if o["page"]["type"] == "show" {
                answer["show"] = o["page"].clone();
            }
        }
        if let Some((_, card)) = self
            .machine
            .cards
            .iter()
            .find(|(_, c)| matches!(c["kind"].as_str(), Some("question" | "address")) && c["state"] == "open")
        {
            answer["question"] = card.clone();
        }
        if let Some(t) = self.machine.talk.turns.last().filter(|t| t.end.as_deref() == Some("gave_up")) {
            answer["error"] = t.text.clone().into();
        }
        if !self.busy()
            && answer.get("error").is_none()
            && let Some(words) = self.skipped.take()
        {
            answer["error"] = words.into();
        }
        answer
    }

    fn start(row: Value, w: &World) -> Result<(Self, Value), String> {
        let mut m = Machine::new(Here::default(), ChoiceStore::in_memory(), Log::in_memory(), w.now);
        let mut queue = VecDeque::new();
        let list = row["steps"]
            .as_array()
            .filter(|l| (1..=add_ons::STEPS_MAX).contains(&l.len()))
            .ok_or("Choose actions first.")?;
        // Independent destinations can still open. A change of space, a split or an action on
        // the front page may depend on what came before, so don't even start those with a lost target.
        let independent = list.iter().all(|a| {
            a["do"] == "open"
                && a.get("space").is_none()
                && matches!(a["where"].as_str(), None | Some("front" | "background"))
                && a["what"].as_array().is_some_and(|items| {
                    items.iter().all(|v| {
                        matches!(v["target"].as_str(), Some("Tab" | "Pin" | "Favorite" | "App"))
                            || v.as_str().is_some_and(|s| {
                                matches!(
                                    steps::reach(s, &Ids::default()),
                                    steps::Reach::Address(_) | steps::Reach::Search
                                )
                            })
                    })
                })
        });
        let mut skipped = None;
        for action in list {
            let name = action["do"].as_str().unwrap_or("");
            if !add_ons::can_save(name) {
                return Err("An add-on can’t do that.".into());
            }
            if let Err(why) = present(action, w) {
                if !independent {
                    return Err(why);
                }
                skipped = Some(why);
                continue;
            }
            let raw = add_ons::unpack(action, &mut m.ids)?;
            steps::check(&raw, &m.ids, w)?;
            queue.push_back(Todo { raw, tool: None });
        }
        if queue.is_empty() {
            return Err(skipped.unwrap_or_else(|| "Choose actions first.".into()));
        }
        m.local = true;
        m.answer(None, w);
        if let Some(now) = &mut m.now {
            now.queue = queue;
            now.whole = true;
        }
        let mut out = vec![];
        m.proceed(w, &mut out);
        let mut press =
            Press { run: random_word(16), window: w.window, row, at: w.now, machine: m, waiting: None, skipped };
        let answer = press.output(out);
        Ok((press, answer))
    }

    fn next(&mut self, p: &Value, w: &World) -> Result<Value, String> {
        let m = &mut self.machine;
        let mut out = vec![];
        if p["stop"] == true {
            m.stop(w, &mut out);
            // The window stops before carrying out the next request. Settle that request as skipped
            // so completed parts of this same step still contribute to its one Undo.
            if let Some(key) = self.waiting.take() {
                m.did(&key, &Object::new(), w, &mut out);
            }
        } else if p["takeBack"] == true && m.now.is_none() && m.doing.is_none() {
            m.undo_turn(1, w, &mut out);
        } else {
            if m.now.is_some() {
                let id = self.row["id"].as_str().unwrap_or("");
                if current(w, id, self.row.get("revision"), "steps")? != self.row {
                    return Err("The add-on changed. Press it again.".into());
                }
            }
            if let Some(card) = p["yes"].as_str() {
                let (_, _, step, _) = m
                    .now
                    .as_ref()
                    .and_then(|now| now.asking.as_ref())
                    .filter(|(id, ..)| id == card)
                    .ok_or("That question is closed.")?;
                present(&crate::chat::add_ons::bind(step, &m.ids)?, w)?;
                m.press(card, &json!("main"), None, w, &mut out);
            } else if let Some(key) = p["did"].as_str().filter(|k| Some(*k) == self.waiting.as_deref()) {
                self.waiting = None;
                m.did(key, p.as_object().unwrap(), w, &mut out);
            } else {
                return Err("That action has ended.".into());
            }
        }
        self.at = w.now;
        Ok(self.output(out))
    }
}

pub(crate) fn pressed(slot: &mut Option<Box<Press>>, library: &Library, action: &str, p: &Value, now: f64) -> Value {
    let window = p["windowId"].as_i64().unwrap_or_default();
    if p["private"] == true || window == 0 {
        if slot.as_ref().is_some_and(|r| r.window == window && r.run == p["run"]) {
            *slot = None;
        }
        return json!({"error":"Add-ons don’t run in private windows."});
    }
    let mut lists = Object::new();
    lists.insert("apps".into(), p["apps"].clone());
    let w = World {
        library,
        facts: &crate::chat::facts::now(),
        window,
        now,
        live: serde_json::from_value(p["live"].clone()).unwrap_or_default(),
        theme: Theme { id: library.space_theme(window).as_deref().unwrap_or("arcadia").into(), ..Default::default() },
        language: None,
        lists,
    };
    if slot.as_ref().is_some_and(|r| now - r.at > IDLE_MS) {
        *slot = None;
    }
    if action == "addOn.run" {
        if slot.as_ref().is_some_and(|r| r.busy()) {
            return json!({"error":"An add-on is already running."});
        }
        let result = current(&w, p["id"].as_str().unwrap_or_default(), p.get("revision"), "steps")
            .map_err(str::to_owned)
            .and_then(|row| Press::start(row, &w));
        return match result {
            Ok((press, answer)) => {
                *slot = Some(Box::new(press));
                answer
            }
            Err(error) => json!({"error":error}),
        };
    }
    let Some(press) = slot.as_mut().filter(|r| r.run == p["run"] && r.window == window) else {
        return json!({"error":"That action has ended."});
    };
    match press.next(p, &w) {
        Ok(answer) => answer,
        Err(error) => {
            *slot = None;
            json!({"error":error})
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::testing::Home;

    #[test]
    fn add_ons_ask_once_without_an_ai_and_stop_between_requests() {
        let h = Home::new();
        h.more_tabs(12);
        let save = h
            .library
            .perform(
                "addOn.save",
                &json!({"patch":{"kind":"steps","name":"Close work",
            "steps":[{"do":"close","ids":[{"target":"Space","id":"s-work"}]}]}}),
            )
            .outcome;
        assert!(save.ok, "{save:?}");
        let mut p = save.result;
        p["windowId"] = 1.into();
        let run = |p: &Value| h.library.perform("addOn.run", p).outcome.result;
        let next = |p: &Value| h.library.perform("addOn.next", p).outcome.result;
        p["private"] = true.into();
        assert!(run(&p)["error"].as_str().unwrap().contains("private"));
        p["private"] = false.into();
        let ask = run(&p);
        assert_eq!(ask["question"]["kind"], "question", "{ask}");
        assert!(ask.get("do").is_none() && run(&p).get("error").is_some());
        let first = next(&json!({"windowId":1,"run":ask["run"],"yes":ask["question"]["id"]}));
        assert_eq!(first["do"]["type"], "closeTab", "{first}");
        let another = next(&json!({"windowId":1,"run":ask["run"],"did":first["do"]["do"],"ok":true}));
        assert_eq!(another["do"]["type"], "closeTab", "{another}");
        let stopped = next(&json!({"windowId":1,"run":ask["run"],"stop":true}));
        assert_eq!(stopped["busy"], false);
        assert_eq!(stopped["undo"], true, "the first tab can still come back");
        assert!(stopped.get("do").is_none());
        let late = next(&json!({"windowId":1,"run":ask["run"],"did":first["do"]["do"],"ok":true}));
        assert!(late.get("do").is_none());
        assert!(run(&p).get("question").is_some());
    }

    #[test]
    fn add_ons_never_substitute_for_a_lost_space_tab_or_app() {
        let h = Home::new();
        for what in ["Space", "Tab", "App"] {
            let mut row = h
                .library
                .perform(
                    "addOn.save",
                    &json!({"patch":{"kind":"steps","name":"Work","steps":[
                        {"do":"open","what":[{"target":what,"id":"gone"}]},
                        {"do":"page","what":"reload"}
                    ]}}),
                )
                .outcome
                .result;
            row["windowId"] = 1.into();
            let pressed = h.library.perform("addOn.run", &row).outcome.result;
            assert!(pressed["error"].as_str().is_some_and(|s| s.contains(&what.to_lowercase())), "{pressed}");
            assert!(pressed.get("do").is_none());
        }
    }

    #[test]
    fn add_ons_an_independent_page_can_still_open_when_an_app_is_gone() {
        let h = Home::new();
        let mut row = h
            .library
            .perform(
                "addOn.save",
                &json!({"patch":{
                "kind":"steps","name":"Start","steps":[
                    {"do":"open","what":[{"target":"App","id":"gone"}]},
                    {"do":"open","what":["https://mail.example.com/u/0/inbox"]}
                ]}}),
            )
            .outcome
            .result;
        row["windowId"] = 1.into();
        let mut answer = h.library.perform("addOn.run", &row).outcome.result;
        if let Some(q) = answer.get("question") {
            answer = h
                .library
                .perform("addOn.next", &json!({"windowId":1,"run":answer["run"],"yes":q["id"]}))
                .outcome
                .result;
        }
        assert_eq!(answer["do"]["type"], "newTab", "{answer}");
        let done = h.library.perform("addOn.next", &json!({"windowId":1,"run":answer["run"],"did":answer["do"]["do"],"ok":true,"result":{"tabId":"new-mail"}})).outcome.result;
        assert_eq!(done["busy"], false);
        assert!(done["error"].as_str().unwrap().contains("app"));
        assert_eq!(done["undo"], true);
    }

    #[test]
    fn add_ons_do_the_saved_steps_in_order_with_one_undo() {
        let h = Home::new();
        let mut row = h
            .library
            .perform(
                "addOn.save",
                &json!({"patch":{"kind":"steps","name":"Work","steps":[
                    {"do":"open","what":[{"target":"Space","id":"s-work"}]},
                    {"do":"open","what":["https://mail.example.com/u/0/inbox"]},
                    {"do":"open","what":["https://forum.example.net/boat"],"where":"beside"}
                ]}}),
            )
            .outcome
            .result;
        row["windowId"] = 1.into();
        let mut out = h.library.perform("addOn.run", &row).outcome.result;
        for (i, name) in ["setSpace", "newTab", "newTab"].iter().enumerate() {
            if let Some(q) = out.get("question") {
                out = h
                    .library
                    .perform("addOn.next", &json!({"run":out["run"],"windowId":1,"yes":q["id"]}))
                    .outcome
                    .result;
            }
            assert_eq!(out["do"]["type"], *name, "{out}");
            if i == 2 {
                assert_eq!(out["do"]["payload"]["split"], true);
            }
            out = h
                .library
                .perform(
                    "addOn.next",
                    &json!({"run":out["run"],"windowId":1,"did":out["do"]["do"],
                "ok":true,"result":{"tabId":format!("page-{i}")}}),
                )
                .outcome
                .result;
        }
        assert_eq!(out["busy"], false);
        assert_eq!(out["undo"], true);
        let back =
            h.library.perform("addOn.next", &json!({"run":out["run"],"windowId":1,"takeBack":true})).outcome.result;
        assert_eq!(back["do"]["payload"]["tabId"], "page-2");
    }
}
