//! What Margin.app can do on the Mac that not every OS's app does (margin-core page/features.rs): the page's hello says
//! these, and the page offers each only then. The Swift carries each out (app/platforms/macos/shell).

use margin_core::page::features::Feature;

pub const FEATURES: &[Feature] = &[
    Feature::BriefAi,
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
    Feature::QuickWindows,
    Feature::ThemeStore,
    Feature::WindowHover,
    Feature::MediaFolders,
    Feature::EaselFiles,
    Feature::BareCards,
    Feature::ThemeScheme,
    Feature::WindowLook,
    Feature::PrivateWindows,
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
