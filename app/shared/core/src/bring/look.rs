//! A look ahead: what a plan would bring, worked out by the code that brings it ([`super::apply::bring`]), nothing written.

use serde_json::{Map, Value, json};

use super::apply::{Choice, Env, bring, left_json};
use super::plan::{Left, LeftWhy, Plan, Profile, links_in};
use super::record::{Counts, runs};
use crate::library::state::LibState;
use crate::protocol::number;

/// What a plan would bring now.
#[derive(Clone, Debug, PartialEq)]
pub struct Look {
    pub app: String,
    /// Only what's new: things brought before aren't in it.
    pub counts: Counts,
    /// Every space of the plan, chosen or not.
    pub spaces: Vec<LookSpace>,
    pub profiles: Vec<Profile>,
    /// Links in other bookmarks that stay there.
    pub other: usize,
    /// The last time something was brought from there, and what of it is in the library.
    pub since: Option<Since>,
    /// Links the person removed since, which stay removed.
    pub removed: usize,
    pub left: Left,
}

#[derive(Clone, Debug, PartialEq)]
pub struct LookSpace {
    pub key: String,
    pub name: String,
    /// Empty: none.
    pub emoji: String,
    pub color: String,
    /// Links in it, new or not.
    pub links: usize,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Since {
    pub run: String,
    /// ms since 1970.
    pub at: f64,
    pub counts: Counts,
}

impl Since {
    pub fn to_json(&self) -> Value {
        json!({ "run": self.run, "at": number(self.at), "counts": self.counts.to_json() })
    }
}

/// The last run from a source that wasn't taken out.
pub fn since(s: &LibState, imports: &Map<String, Value>, app: &str) -> Option<Since> {
    let (run, last) = runs(imports).into_iter().rfind(|(_, r)| r.app == app && r.undone.is_none())?;
    Some(Since { run, at: last.at, counts: last.made.still_in(s).counts() })
}

pub fn look(s: &LibState, imports: &Map<String, Value>, plan: &Plan, choice: &Choice, env: &Env) -> Look {
    let done = bring(s, imports, plan, choice, env);
    let left = done.run.left;
    Look {
        app: plan.app.clone(),
        counts: done.new,
        spaces: plan
            .spaces
            .iter()
            .map(|sp| LookSpace {
                key: sp.key.clone(),
                name: sp.name.clone(),
                emoji: sp.emoji.clone(),
                color: sp.color.clone().unwrap_or_else(|| crate::session::first_run::FIRST_SPACE.2.to_owned()),
                links: links_in(&sp.rows),
            })
            .collect(),
        profiles: plan.profiles.clone(),
        other: done.other,
        since: since(s, imports, &plan.app),
        removed: left.n(LeftWhy::Removed),
        left,
    }
}

impl Look {
    pub fn to_json(&self) -> Value {
        let spaces: Vec<Value> = self
            .spaces
            .iter()
            .map(|sp| json!({ "key": sp.key, "name": sp.name, "icon": sp.emoji, "color": sp.color, "links": sp.links }))
            .collect();
        let profiles: Vec<Value> = self.profiles.iter().map(|p| json!({ "key": p.key, "name": p.name })).collect();
        let mut o = json!({
            "counts": self.counts.to_json(), "spaces": spaces, "profiles": profiles, "other": self.other,
            "left": left_json(&self.left),
        });
        if let Value::Object(o) = &mut o {
            if let Some(since) = &self.since {
                o.insert("since".into(), since.to_json());
            }
            if self.removed > 0 {
                o.insert("removed".into(), json!(self.removed));
            }
        }
        o
    }
}
