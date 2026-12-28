//! A copy's set imported once, at its link (the TS copy's retirement, step c, with MacPro, 2026-12-02): a copy keeps
//! nothing new; what it already stored is asked of it once, read only (`importSet`, extension/shared/data-set.ts
//! `importSetFrom`: the five collections the import reads), and imported on its own (library/object.rs `import_set`:
//! its marker `imports.sets`; a set that's only the extension's untouched defaults imports nothing, marked all the
//! same). A set the import took already (the first import's `imports.done.sets`, or its own marker) is never asked
//! for. No answer, an error, not a set: nothing imported, no marker: asked again at the next link.

use serde_json::json;

use super::exec::{Either, first_of};
use super::{Command, Core, object};
use crate::library::import;
use crate::library::object::{COPY_BROWSER, COPY_SET};

/// How long a copy's answer is waited for (its storage read and the set made: well under a second).
const WAIT: f64 = 10.0;

impl Core {
    /// A copy's link came up, its browser said: its set asked for and imported, unless the import took it already.
    pub(crate) fn copy_linked(&self, browser: &str, profile: &str) {
        if !import::known_browser(browser) || profile.is_empty() {
            return;
        }
        let done = self.library.item("imports", "done");
        let sets = self.library.item("imports", "sets");
        if import::imported_in(done.as_ref(), sets.as_ref(), browser, profile) {
            return;
        }
        // Imported when its browser went by another name (Brave's, `chrome`): that browser's from now on, not again.
        if import::named_before(done.as_ref(), sets.as_ref(), browser, profile).is_some() {
            self.perform(COPY_BROWSER, object(json!({ "browser": browser, "profile": profile })));
            return;
        }
        let Some(c) = self.rc() else { return };
        let (browser, profile) = (browser.to_string(), profile.to_string());
        self.exec.spawn_now(async move {
            let command =
                Command::Ask { profile: profile.clone(), kind: "importSet".into(), payload: object(json!({})) };
            let answer = match first_of(c.exec.command(command), c.sleep(WAIT)).await {
                Either::A(answer) => answer,
                Either::B(()) => return c.note(format!("library: {browser}:{profile}'s set not answered in time")),
            };
            let Some(values) = answer.get("result").and_then(|r| r.get("values")).filter(|v| v.is_object()) else {
                let why = answer.get("error").and_then(|e| e.as_str()).unwrap_or("no set");
                return c.note(format!(
                    "library: {browser}:{profile}'s set not given ({why}): asked again at its next link"
                ));
            };
            let payload = json!({ "browser": browser, "profile": profile, "values": values });
            c.perform(COPY_SET, object(payload));
        });
    }
}
