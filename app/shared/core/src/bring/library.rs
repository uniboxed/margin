//! The library's side of bringing things in ([`Library`]): each is worked out by the code beside this ([`super::apply`]),
//! stored as one save that's waited for, and told once. The page's words for it: docs in [`super`].

use super::apply::{self, Choice, Done, Here, TakenOut};
use super::look::{self, Look, Since};
use super::plan::{Left, Plan};
use super::record::{Run, runs};
use super::{Why, apply::Env};
use crate::browsers;
use crate::library::Library;
use crate::library::js;
use crate::library::state::LibState;
use crate::session::app_settings::SETTINGS;

impl Library {
    /// `f` with what a run needs from outside.
    fn with_env<T>(&self, f: impl FnOnce(&Env) -> T) -> T {
        let asked = self.ask_env();
        let letters = asked.ids.into_iter().find(|id| !id.is_empty() && id.bytes().all(|c| c.is_ascii_alphanumeric()));
        let letters = letters.unwrap_or_else(|| js::random_letters(4));
        let per_profile = self.item(SETTINGS, "favoritesScope").is_some_and(|v| v == "profile");
        let keep_personal = self.item(SETTINGS, "firstStart").is_some_and(|m| m["is"] != "open");
        f(&Env { now: asked.now, letters: &letters, per_profile, keep_personal })
    }

    /// What a plan would bring now: nothing is written.
    pub fn import_look(&self, plan: &Plan, choice: &Choice) -> Look {
        self.with_env(|env| look::look(&self.state(), &self.live("imports"), plan, choice, env))
    }

    /// The first start's one press: everything of a plan (but the other bookmarks), only while nobody has anything in the
    /// library ([`Why::NotNew`]).
    pub fn import_first(&self, plan: &Plan, opens_in: &str) -> Result<Here, Why> {
        if self.item(SETTINGS, "firstStart").is_some_and(|m| m["is"] != "open" || !m["picked"].is_null())
            || !apply::is_new(&self.state())
        {
            return Err(Why::NotNew);
        }
        self.import_plan(plan, &Choice::all(opens_in))
    }

    /// The chosen part of a plan brought, with its record, in one save. Nothing new: nothing is written, and the answer
    /// names no run. [`Why::Save`]: nothing changed.
    pub fn import_plan(&self, plan: &Plan, choice: &Choice) -> Result<Here, Why> {
        let before = self.state();
        let done = self.with_env(|env| apply::bring(&before, &self.live("imports"), plan, choice, env));
        let Done { state, records, id, run, new, .. } = done;
        self.save_import(&before, &state, &records)?;
        if !records.is_empty() {
            self.say(format!("library: brought from {}: {}{}", plan.app, new.line(), left_line(&run.left)));
        }
        Ok(Here::of(&id, &run, &self.state()))
    }

    /// The other bookmarks of a run's spaces, into them and that run's record ("Bring Them Too").
    pub fn import_more(&self, plan: &Plan, id: &str) -> Result<Here, Why> {
        let run = self.import_run(id).filter(|r| r.undone.is_none() && r.app == plan.app).ok_or(Why::Unknown)?;
        self.import_plan(plan, &Choice::more(id, &run))
    }

    /// Everything a run brought in another browser, in one save. None of the person's own changes.
    pub fn import_opens(&self, id: &str, browser: &str) -> Result<Here, Why> {
        let run = self.import_run(id).filter(|r| r.undone.is_none() && browsers::known(browser)).ok_or(Why::Unknown)?;
        let before = self.state();
        let (state, run) = apply::opens(&before, &run, browser);
        self.save_import(&before, &state, &[(id.to_owned(), run.clone())])?;
        self.say(format!("library: what came from {} opens in {browser}", run.app));
        Ok(Here::of(id, &run, &self.state()))
    }

    /// A run as it is in the library now (after a restart too).
    pub fn import_here(&self, id: &str) -> Option<Here> {
        Some(Here::of(id, &self.import_run(id)?, &self.state()))
    }

    /// The last run from a source that wasn't taken out: the page's row says when it was.
    pub fn import_since(&self, app: &str) -> Option<Since> {
        look::since(&self.state(), &self.live("imports"), app)
    }

    /// Margin's copy of the extension linked in one of a browser's profiles (`folder`: that profile's folder's name;
    /// `profile`: its id here): the spaces that waited for it open there now. How many records changed.
    pub fn import_linked(&self, browser: &str, folder: &str, profile: &str) -> Result<usize, Why> {
        let before = self.state();
        let (state, records) = apply::linked(&before, &self.live("imports"), browser, folder, profile);
        self.save_import(&before, &state, &records)?;
        Ok(records.len())
    }

    /// Everything a run brought out of the library again, in one save. (A run taken out already: nothing more goes.)
    pub fn take_out(&self, id: &str) -> Result<TakenOut, Why> {
        let run = self.import_run(id).ok_or(Why::Unknown)?;
        if run.undone.is_some() {
            return Ok(TakenOut { run: id.to_owned(), ..TakenOut::default() });
        }
        let before = self.state();
        let (state, run, out) = self.with_env(|env| apply::take_out(&before, id, &run, env.now, env.letters));
        self.save_import(&before, &state, &[(id.to_owned(), run.clone())])?;
        let stayed = out.stayed.n;
        self.say(format!("library: taken out what came from {}: {}, stayed {stayed}", run.app, out.counts.line()));
        Ok(out)
    }

    fn import_run(&self, id: &str) -> Option<Run> {
        runs(&self.live("imports")).into_iter().find(|(i, _)| i == id).map(|(_, r)| r)
    }

    fn save_import(&self, before: &LibState, after: &LibState, records: &[(String, Run)]) -> Result<(), Why> {
        if records.is_empty() {
            return Ok(());
        }
        self.commit_saved(&apply::changes(before, after, records)).map(drop).map_err(|e| {
            self.say(format!("library: an import not saved, nothing changed: {e}"));
            Why::Save
        })
    }
}

/// `, left behind: notWeb 3`: counts, no titles.
fn left_line(left: &Left) -> String {
    let said: Vec<String> = left.groups().map(|(why, g)| format!("{} {}", why.word(), g.n)).collect();
    if said.is_empty() { String::new() } else { format!("; left behind: {}", said.join(", ")) }
}
