//! The apps on Windows (step 6b-1; the rule that lists them is margin-core's `apps`): each one the shell's AppsFolder
//! has, by its parsing name, which is what Windows starts it by (`shell:AppsFolder\<id>`): a packaged app's
//! AppUserModelID (`PackageFamilyName!AppId`), a desktop app's explicit AppUserModelID, or, for a desktop app with
//! none, the id Windows makes from its path (a known folder's GUID and the rest of the path, or the full path). That
//! id is the target's `bundle` (the core reads it as opaque); the route key stays the executable's path, read from
//! its window's process. What's hostable is judged here: a packaged app, or one that is (or links to) an executable;
//! documents, web links, consoles of settings and help files aren't. OS-neutral.

use margin_core::apps::{Found, app_token};

/// Margin's own AppUserModelID on Windows (the Mac's `com.unibox.margin`): set on `--hosted`'s process, and listed
/// in the palette when the shell has it, hostable or not, as the Mac lists Margin itself.
pub const OWN: &str = "Unibox.Margin";

/// One app as the shell lists it: its parsing name (its id), its name as the Start menu shows it, and, for a shortcut,
/// what it starts (its target's path).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Item {
    pub id: String,
    pub name: String,
    pub target: Option<String>,
}

/// A packaged app's id: `PackageFamilyName!AppId`.
pub fn packaged(id: &str) -> bool {
    id.contains('!')
}

fn executable(path: &str) -> bool {
    path.len() > 4 && path[path.len() - 4..].eq_ignore_ascii_case(".exe")
}

/// Whether Margin can host it: a packaged app, or a desktop app that is (or whose shortcut starts) an executable.
pub fn hostable(item: &Item) -> bool {
    packaged(&item.id) || executable(&item.id) || item.target.as_deref().is_some_and(executable)
}

/// The shell's apps as the core's catalog takes them, each by its app id (margin-core `app_token`: a Windows id isn't
/// one as Margin's library and page take it; one too long left out).
pub fn found(items: &[Item]) -> Vec<Found> {
    items
        .iter()
        .filter_map(|i| Some(Found { id: app_token(&i.id)?, name: i.name.clone(), hostable: hostable(i) }))
        .collect()
}

/// What Windows starts an app by.
pub fn launch_target(id: &str) -> String {
    format!("shell:AppsFolder\\{id}")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: &str, name: &str, target: Option<&str>) -> Item {
        Item { id: id.into(), name: name.into(), target: target.map(str::to_owned) }
    }

    #[test]
    fn packaged_apps_and_executables_are_hostable_documents_and_links_arent() {
        assert!(hostable(&item("Microsoft.WindowsNotepad_8wekyb3d8bbwe!App", "Notepad", None)));
        assert!(hostable(&item("{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\charmap.exe", "Character Map", None)));
        assert!(hostable(&item(
            "Chrome",
            "Google Chrome",
            Some("C:\\Program Files\\Google\\Chrome\\Application\\chrome.EXE")
        )));
        assert!(!hostable(&item("Chrome", "x", None)), "an explicit id with nothing known it starts");
        assert!(!hostable(&item("https://example.com/", "A web link", None)));
        assert!(!hostable(&item(
            "{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\\Git\\ReleaseNotes.html",
            "Git Release Notes",
            None
        )));
        assert!(!hostable(&item(
            "Microsoft.Windows.Computer",
            "Computer Management",
            Some("C:\\Windows\\system32\\compmgmt.msc")
        )));
        assert!(!hostable(&item(".exe", "Just an extension", None)));
    }

    #[test]
    fn the_shells_list_as_the_cores_catalog_takes_it_and_starts_it() {
        let items = [item("A!App", "Calculator", None), item("doc.txt", "Readme", None)];
        let f = found(&items);
        assert_eq!((f[0].id.as_str(), f[0].name.as_str(), f[0].hostable), ("win.A-21App", "Calculator", true));
        assert!(!f[1].hostable);
        assert_eq!(launch_target("A!App"), "shell:AppsFolder\\A!App");
        // (Margin itself listed by the core's rule even if not hostable.)
        let mine = [item(OWN, "Margin", None)];
        let own = app_token(OWN).unwrap();
        let listed = margin_core::apps::list(&found(&mine), &own, &|a, b| a.cmp(b)).len();
        assert_eq!(listed, 1);
    }
}
