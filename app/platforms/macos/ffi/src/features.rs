//! What Margin.app can do on the Mac that not every OS's app does (margin-core page/features.rs): the page's hello says
//! these, and the page offers each only then. The Swift carries each out (app/platforms/macos/shell).

use margin_core::page::features::Feature;

pub const FEATURES: &[Feature] = &[
    Feature::BriefAi,
    Feature::Ask,
    Feature::ThemeChanges,
    Feature::PageToolbar,
    Feature::Haptics,
    Feature::SpaceTransitions,
    Feature::LiveResize,
    Feature::FillsPanes,
    Feature::Pip,
    Feature::AppDock,
    Feature::BrowserChoice,
    Feature::SaveMemory,
    Feature::DefaultBrowser,
    Feature::OpenAtSignIn,
    Feature::QuickWindows,
    Feature::ThemeStore,
    Feature::WindowHover,
    Feature::MediaFolders,
    Feature::EaselFiles,
    Feature::BareCards,
    Feature::ThemeScheme,
    Feature::WindowLook,
    Feature::PrivateWindows,
    Feature::Updates,
    Feature::ErrorReports,
    Feature::Importing,
    Feature::FirstStart,
];

/// Those there are now: a preview's card has no bar only where its window's title bar can be drawn over, and Margin's
/// window is only ever a window where it may leave the display's whole size (`MarginWindows.Options.alwaysFullScreen`).
pub fn with(covers_title: bool, window_look: bool) -> Vec<Feature> {
    let there = |f: &Feature| match f {
        Feature::BareCards => covers_title,
        Feature::WindowLook => window_look,
        _ => true,
    };
    FEATURES.iter().copied().filter(there).collect()
}

/// Whether Margin.app has a feature (its name: `Feature::name`), for the Swift that has to know by itself: the menu bar's
/// items and what a key opens (MarginWindow.swift `AppFeature`).
///
/// # Safety
/// `name` points at `len` readable bytes (or null: no).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_has_feature(name: *const u8, len: usize) -> bool {
    crate::data::text(name, len).is_some_and(|name| FEATURES.iter().any(|f| f.name() == name))
}

/// What Margin knows about itself, as the build wrote it into the app (margin-core chat/facts.rs), handed over once at the
/// start; any thread. What can be changed of a theme is a part of the same file (library/fields.rs): `settings.start`
/// (data.rs) comes after it. False: it couldn't be read, and nothing changed.
///
/// # Safety
/// `file` points at `len` readable bytes (or null: false).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn margin_facts_set(file: *const u8, len: usize) -> bool {
    if file.is_null() {
        return false;
    }
    // SAFETY: the caller's word above.
    let file = unsafe { std::slice::from_raw_parts(file, len) };
    if !margin_core::chat::facts::set(file, FEATURES) {
        return false;
    }
    margin_core::library::fields::set(file);
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use margin_core::shortcuts::AppCommand;

    #[test]
    fn a_feature_is_asked_by_its_name() {
        let has = |name: &str| unsafe { margin_has_feature(name.as_ptr(), name.len()) };
        assert!(!has("addOns"));
        assert!(has("pip") && has("openAtSignIn") && !has("") && !has("pi"));
        assert!(!unsafe { margin_has_feature(std::ptr::null(), 3) });
        for f in Feature::ALL {
            assert_eq!(has(f.name()), FEATURES.contains(f), "{f:?}");
        }
    }

    #[test]
    fn what_margin_knows_of_itself_is_handed_over() {
        let set = |file: &[u8]| unsafe { margin_facts_set(file.as_ptr(), file.len()) };
        assert!(!unsafe { margin_facts_set(std::ptr::null(), 3) } && !set(b"{"));
        assert!(set(br#"{"v":1,"lines":[{"id":"margin","kind":"thing","name":"Margin","words":[],"text":"It is."}]}"#));
        assert_eq!(margin_core::chat::facts::now().all[0].help, "It is.");
    }

    #[test]
    fn the_themes_two_keys_come_with_their_feature() {
        // (Naming `Feature::ThemeChanges` above and emptying `AppCommand::LATER` go together.)
        for command in [AppCommand::EditTheme, AppCommand::ThemeChanges] {
            assert_eq!(AppCommand::LATER.contains(&command), !FEATURES.contains(&Feature::ThemeChanges), "{command:?}");
        }
    }
}
