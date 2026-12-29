//! The one look the app keeps for Set Up. Files never cross the page boundary. Only the look that produced
//! the list on screen can be brought, and only its own latest run can be replaced by Choose.
use crate::bring::{Choice, Here, Plan, Why, apply};
use crate::browsers;
use crate::library::{Library, js};
use crate::session::app_settings::SETTINGS;
use serde_json::{Value, json};

pub const NAMES: &[&str] = &[
    "import.sources",
    "import.first",
    "import.look",
    "import.pick",
    "import.run",
    "import.opens",
    "import.more",
    "import.left",
    "import.undo",
    "import.stop",
    "start.empty",
    "start.on",
    "start.later",
    "start.close",
    "start.ready",
    "start.login",
    "start.check",
    "start.again",
    "start.outside",
];

#[derive(Default)]
pub struct Bring {
    pending: Option<Pending>,
}

struct Pending {
    plan: Plan,
    key: String,
    until: f64,
    found: Value,
    here: Option<Here>,
}

pub fn message(step: &str, mut v: Value) -> Value {
    v["type"] = "import".into();
    v["step"] = step.into();
    v
}

pub fn failed(from: &str, why: Why) -> Value {
    message("failed", json!({"from": from, "why": why.word()}))
}

pub fn first_allowed(lib: &Library) -> bool {
    lib.item(SETTINGS, "firstStart").is_some_and(|m| m["is"] == "open" && m["picked"].is_null())
        && apply::untouched(&lib.state())
}

/// Only the app changes the mark. It is separate from the page's preference patch.
pub fn mark(lib: &Library, action: &str, from: &str) -> Result<Value, Why> {
    use crate::library::values::Change;
    let Some(mut m) = lib.item(SETTINGS, "firstStart") else { return Ok(Value::Null) };
    let open = m["is"] == "open";
    let mut changes = Vec::new();
    match action {
        "here" | "start.empty" if open => {
            if !m["picked"].is_null() && action == "start.empty" {
                return Ok(m);
            }
            m["picked"] = if action == "start.empty" { "empty" } else { from }.into();
            changes.push(Change::Set { collection: SETTINGS, id: "sidebarPinnedOpen".into(), value: true.into() });
        }
        "undone" if open && apply::untouched(&lib.state()) => {
            if let Some(o) = m.as_object_mut() {
                o.remove("picked");
            }
            changes.push(Change::Set { collection: SETTINGS, id: "sidebarPinnedOpen".into(), value: false.into() });
        }
        "start.later" | "start.close" if open => m["is"] = "skipped".into(),
        "start.ready" if open || m["is"] == "skipped" => m["is"] = "done".into(),
        "access" if open || m["is"] == "skipped" => m["asked"] = true.into(),
        _ => return Ok(m),
    }
    changes.push(Change::Set { collection: SETTINGS, id: "firstStart".into(), value: m.clone() });
    lib.commit_saved(&changes).map_err(|_| Why::Save)?;
    Ok(m)
}

impl Bring {
    pub fn stop(&mut self) {
        self.pending = None;
    }

    pub fn expire(&mut self, at: f64) {
        if self.pending.as_ref().is_some_and(|p| at >= p.until) {
            self.stop();
        }
    }

    /// The choice stays available for ten minutes after bringing, to change it or add the other bookmarks.
    pub fn look(&mut self, lib: &Library, plan: Plan, first: bool, opens: &str, at: f64) -> Result<Value, Why> {
        self.stop();
        if first && !first_allowed(lib) {
            return Err(Why::NotNew);
        }
        if !browsers::known(opens) {
            return Err(Why::Unknown);
        }
        let key = js::random_letters(18);
        let mut found = message("found", lib.import_look(&plan, &Choice::all(opens)).to_json());
        found["from"] = plan.app.clone().into();
        found["look"] = key.clone().into();
        found["opensIn"] = opens.into();
        let mut pending = Pending { plan, key, until: at + 600_000., found, here: None };
        let answer = if first {
            let here = lib.import_first(&pending.plan, opens)?;
            pending.show(here)
        } else {
            pending.found.clone()
        };
        self.pending = Some(pending);
        Ok(answer)
    }

    pub fn request(&mut self, lib: &Library, kind: &str, arg: &Value, at: f64) -> Result<Value, Why> {
        self.expire(at);
        let run = arg["run"].as_str().unwrap_or_default();
        match kind {
            "import.stop" => {
                self.stop();
                return Ok(message("stopped", json!({})));
            }
            "import.undo" => {
                let answer = lib.take_out(run)?;
                self.stop();
                return Ok(message("undone", answer.to_json()));
            }
            "import.left" => {
                let here = self
                    .pending
                    .as_ref()
                    .and_then(|p| p.here.as_ref())
                    .filter(|h| h.run == run)
                    .cloned()
                    .or_else(|| lib.import_here(run))
                    .ok_or(Why::Unknown)?;
                return Ok(message("left", json!({"groups": apply::left_groups(&here.left)})));
            }
            "import.opens" => {
                let mut here = lib.import_opens(run, arg["browser"].as_str().ok_or(Why::Unknown)?)?;
                if let Some(p) = self.pending.as_mut().filter(|p| p.run() == Some(run)) {
                    if let Some(before) = &p.here {
                        here.other = before.other;
                        here.left = before.left.clone();
                    }
                    return Ok(p.show(here));
                }
                return Ok(shown(&here));
            }
            _ => {}
        }
        let p = self.pending.as_mut().ok_or(Why::Unknown)?;
        let here = match kind {
            "import.run" if arg["look"] == p.key && p.run() == arg["instead"].as_str() => {
                let opens = arg["opensIn"].as_str().filter(|b| browsers::known(b)).ok_or(Why::Unknown)?;
                let mut choice = Choice::from_json(&arg["take"], opens);
                choice.instead = p.run().map(str::to_owned);
                lib.import_plan(&p.plan, &choice)?
            }
            "import.more" if p.run() == Some(run) => lib.import_more(&p.plan, run)?,
            _ => return Err(Why::Unknown),
        };
        Ok(p.show(here))
    }
}

fn shown(here: &Here) -> Value {
    let mut answer = message("here", here.to_json());
    answer["alone"] = here.alone.into();
    answer
}

impl Pending {
    fn run(&self) -> Option<&str> {
        self.here.as_ref().map(|h| h.run.as_str())
    }

    fn show(&mut self, here: Here) -> Value {
        let mut answer = shown(&here);
        answer["found"] = self.found.clone();
        self.here = Some(here);
        answer
    }
}
