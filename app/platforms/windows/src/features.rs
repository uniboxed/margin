//! What Margin for Windows can do that not every OS's app does (margin-core page/features.rs): the page's hello says these,
//! and the page offers each only then. A feature carried out here (hosted/win32.rs, hosted/window.rs) is named here.

use margin_core::page::features::Feature;

pub const FEATURES: &[Feature] = &[Feature::DefaultBrowser, Feature::OpenAtSignIn, Feature::WindowLook];
