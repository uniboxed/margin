//! What an OS's app can do that not every one does: said to Margin's page in its hello (`platform.features`), which
//! offers a feature only then and never works it out from the OS (app/shared/ui/host-app.ts). Each app has its one list:
//! the Mac's in app/platforms/macos/ffi/src/features.rs, Windows' in app/platforms/windows/src/features.rs. A feature is
//! added to an OS by carrying it out there and naming it in that list; a new one, by a line here (docs/EXTENDING.md).

macro_rules! features {
    ($($(#[$doc:meta])* $variant:ident = $name:literal,)*) => {
        #[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
        pub enum Feature {
            $($(#[$doc])* $variant,)*
        }

        impl Feature {
            pub const ALL: &[Feature] = &[$(Feature::$variant,)*];

            /// Its name as the page reads it.
            pub const fn name(self) -> &'static str {
                match self {
                    $(Feature::$variant => $name,)*
                }
            }
        }
    };
}

features! {
    /// Smart Intelligence: the chat, the morning brief and their page (docs/BRIEF.md).
    BriefAi = "briefAi",
    /// A toolbar over a page, with its browser's own controls (behaviors/toolbar.ts).
    PageToolbar = "pageToolbar",
    /// Ticks felt in a trackpad (`haptic`).
    Haptics = "haptics",
    /// The space transitions besides the circle, and Settings' preview of one (`cover`).
    SpaceTransitions = "spaceTransitions",
    /// The hosted windows followed while the page area's edge moves, what they leave of it drawn by the page at once.
    LiveResize = "liveResize",
    /// What a split's windows leave of their panes drawn in their own colours meanwhile.
    FillsPanes = "fillsPanes",
    /// Picture in picture (session/pip.rs).
    Pip = "pip",
    /// Apps opened in Margin's window kept out of the Dock (host/docked.rs).
    AppDock = "appDock",
    /// Settings › Browser: the browser web pages open in, and what each needs (`settings.browserSetup`).
    BrowserChoice = "browserChoice",
    /// Margin's own pages with less memory (Settings › Tabs).
    SaveMemory = "saveMemory",
    /// Margin as the OS's default browser (session/links.rs).
    DefaultBrowser = "defaultBrowser",
    /// Links from other apps in a quick window (session/quick.rs).
    QuickWindows = "quickWindows",
    /// A browser's private window as an item of Margin's (session/private.rs).
    PrivateWindows = "privateWindows",
    /// Margin opening at sign-in, set by Margin (session/sign_in.rs).
    OpenAtSignIn = "openAtSignIn",
    /// The theme store (docs/THEME-STORE.md): its list, a theme shared to it or copied, Load Unpacked.
    ThemeStore = "themeStore",
    /// The pointer over Margin's window said by the app, wherever the hosted window lies (`hover`).
    WindowHover = "windowHover",
    /// The person's pictures and videos in the Library, from their folders.
    MediaFolders = "mediaFolders",
    /// An easel's pictures picked, and its exports saved, through the app.
    EaselFiles = "easelFiles",
    /// A preview's card with no bar of Margin's over its page: its window's own title bar is drawn over in the page's colour.
    BareCards = "bareCards",
    /// A theme drawn light or dark whatever the system is (the theme store's option; library/object.rs `space_appearance`).
    ThemeScheme = "themeScheme",
    /// Its window can be a window as well as cover the display: the third window button goes between the two. Without it
    /// the window always covers the display, and that button leaves the page alone on it (ui/runtime.ts `pageAlone`).
    WindowLook = "windowLook",
    /// Ask: its panel over the page, its key and menu item (chat/mod.rs, app/shared/ui/ask/).
    Ask = "ask",
    /// Edit Theme and a theme's list of changes, in that panel (library/changes.rs, app/shared/ui/theme-edit/).
    ThemeChanges = "themeChanges",
    /// Margin's own updates (updates/): what Settings shows and does about them.
    Updates = "updates",
    /// The errors in Margin itself, sent to the people who make it if the person says so: the switch in Settings, and the
    /// page's own errors told to the app (ErrorReports.swift).
    ErrorReports = "errorReports",
    Importing = "importing",
    FirstStart = "firstStart",
    /// Personal actions, saved questions and cards. No platform offers them yet.
    AddOns = "addOns",
}

/// The features' names as the hello has them: a JSON list.
pub(crate) fn json(features: &[Feature]) -> String {
    serde_json::Value::from(features.iter().map(|f| f.name()).collect::<Vec<_>>()).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_has_a_name_of_its_own() {
        for (i, f) in Feature::ALL.iter().enumerate() {
            assert!(f.name().bytes().all(|b| b.is_ascii_alphanumeric()), "{f:?}");
            assert!(Feature::ALL[i + 1..].iter().all(|g| g.name() != f.name()), "{f:?}");
        }
        assert_eq!(json(&[Feature::Pip, Feature::Haptics]), r#"["pip","haptics"]"#);
        assert_eq!(json(&[]), "[]");
    }
}
