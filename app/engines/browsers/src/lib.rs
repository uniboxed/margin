//! The browsers Margin works with, one row each ([`ALL`]): the one place in the app that names them. The core
//! (app/shared/core), the connector (app/shared/connector), the Mac's app (through margin-ffi, `Browsers.swift`) and
//! Windows' read it, and ask what a browser does ([`tabbed`], [`by_connector`]), never which one it is
//! (tests/one-table.test.ts). Adding a browser: docs/EXTENDING.md.
//!
//! What only one engine's browsers have (host files, setup checks, extensions, toolbars) stays in that engine's folder.
//! The browsers a person's things can be brought from, others too: [`sources`].

pub mod sources;

/// What a browser is built on: its build of Margin's extension (extension/engines/) and its folder here.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Engine {
    WebKit,
    Chromium,
    Gecko,
}

impl Engine {
    pub const ALL: [Engine; 3] = [Engine::WebKit, Engine::Chromium, Engine::Gecko];

    pub const fn name(self) -> &'static str {
        match self {
            Engine::WebKit => "webkit",
            Engine::Chromium => "chromium",
            Engine::Gecko => "gecko",
        }
    }

    /// The Origin its extensions' pages open a socket from starts so.
    pub const fn origin(self) -> &'static str {
        match self {
            Engine::WebKit => "safari-web-extension://",
            Engine::Chromium => "chrome-extension://",
            Engine::Gecko => "moz-extension://",
        }
    }
}

/// How a browser's copy of the extension finds the app.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Link {
    /// The extension handler inside Margin.app (a Safari web extension's).
    Handler,
    /// Margin's connector, which the browser starts (native messaging).
    Connector,
}

/// How a browser's web items are given windows.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Pages {
    /// Tabs of one window per profile: a switch shows another tab of it.
    Tabs,
    /// A window of its own for each item.
    Windows,
}

/// How a private window of a browser's is opened (margin-core session/private.rs). Never by a switch at its start where
/// that could open a normal window instead: Chromium's `--incognito` does, where private windows are turned off.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum PrivateWay {
    /// Asked of Margin's copy in the space's profile; its menu's item where none is linked.
    Extension,
    /// Its menu's item.
    Menu,
    /// Its menu's item, or a second start handing the address to the one that runs (GeckoSetup.privately).
    MenuOrStart,
}

/// A browser's private windows on the Mac: its own word for one, its switch that lets an extension into them (as its page
/// for the extension says it), its menu item's key (always with ⇧⌘: Brave's ⌥⌘N is a window with Tor), and how Margin
/// opens a whole one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Private {
    pub word: &'static str,
    pub allow: &'static str,
    pub key: &'static str,
    pub way: PrivateWay,
}

/// A browser on the Mac.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Mac {
    /// Its bundle ids: the everyday one, then its other editions.
    pub bundles: &'static [&'static str],
    /// The app's whole name, as the Finder says it.
    pub app: &'static str,
    /// Its data's folder, under ~/Library/Application Support (none: it isn't there).
    pub data: Option<&'static str>,
    /// The folder whose `NativeMessagingHosts` it looks for Margin's host file in, when that isn't `data`.
    pub hosts: Option<&'static str>,
    /// Its own page for its extensions, which Settings can open.
    pub extensions: Option<&'static str>,
    /// Where Developer mode is, if this browser takes an unpacked folder.
    pub settings: Option<&'static str>,
    pub developer_mode: Option<&'static str>,
    /// What to press on Margin's page in the Chrome Web Store, if this browser takes extensions from there.
    pub store: Option<&'static str>,
    pub private: Private,
}

/// A browser on Windows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Windows {
    pub exe: &'static str,
    /// Its data's folder, under %LOCALAPPDATA%.
    pub data: &'static [&'static str],
}

/// One browser. `mac`, `windows`: where Margin hosts its pages (`None`: not on that OS, or not yet).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Browser {
    /// Its name in the library, the settings and the link (docs/PROTOCOL.md): saved, so never changed.
    pub id: &'static str,
    /// Its name as Margin says it.
    pub name: &'static str,
    pub engine: Engine,
    pub link: Link,
    pub pages: Pages,
    /// Its program's name has this in it, in lowercase, on every OS (the connector's word for who started it). `None`:
    /// no name of its own to go by ([`of_program`]).
    pub program: Option<&'static str>,
    pub mac: Option<Mac>,
    pub windows: Option<Windows>,
}

/// Every browser, in the order Settings lists them.
pub const ALL: &[Browser] = &[
    Browser {
        id: "safari",
        name: "Safari",
        engine: Engine::WebKit,
        link: Link::Handler,
        pages: Pages::Tabs,
        program: None,
        mac: Some(Mac {
            bundles: &["com.apple.Safari", "com.apple.SafariTechnologyPreview"],
            app: "Safari",
            data: None,
            hosts: None,
            extensions: None,
            settings: None,
            developer_mode: None,
            store: None,
            private: Private { word: "Private", allow: "Allow in Private Browsing", key: "N", way: PrivateWay::Menu },
        }),
        windows: None,
    },
    Browser {
        id: "chrome",
        name: "Chrome",
        engine: Engine::Chromium,
        link: Link::Connector,
        pages: Pages::Windows,
        program: None,
        mac: Some(Mac {
            bundles: &["com.google.Chrome"],
            app: "Google Chrome",
            data: Some("Google/Chrome"),
            hosts: None,
            extensions: Some("chrome://extensions"),
            settings: Some("chrome://settings/"),
            developer_mode: Some("top right"),
            store: Some("Press Add to Chrome, then Add extension."),
            private: Private { word: "Incognito", allow: "Allow in Incognito", key: "N", way: PrivateWay::Extension },
        }),
        windows: Some(Windows { exe: "chrome.exe", data: &["Google", "Chrome", "User Data"] }),
    },
    Browser {
        id: "edge",
        name: "Edge",
        engine: Engine::Chromium,
        link: Link::Connector,
        pages: Pages::Windows,
        program: Some("edge"),
        mac: Some(Mac {
            bundles: &["com.microsoft.edgemac"],
            app: "Microsoft Edge",
            data: Some("Microsoft Edge"),
            hosts: None,
            extensions: Some("edge://extensions"),
            settings: Some("edge://settings/"),
            developer_mode: Some("bottom left"),
            store: Some("Press Get, then Add extension. If Edge asks about other stores first, allow them."),
            private: Private { word: "InPrivate", allow: "Allow in InPrivate", key: "N", way: PrivateWay::Extension },
        }),
        windows: Some(Windows { exe: "msedge.exe", data: &["Microsoft", "Edge", "User Data"] }),
    },
    Browser {
        id: "brave",
        name: "Brave",
        engine: Engine::Chromium,
        link: Link::Connector,
        pages: Pages::Windows,
        program: Some("brave"),
        mac: Some(Mac {
            bundles: &[
                "com.brave.Browser",
                "com.brave.Browser.beta",
                "com.brave.Browser.nightly",
                "com.brave.Browser.origin",
            ],
            app: "Brave Browser",
            data: Some("BraveSoftware/Brave-Browser"),
            hosts: Some("Google/Chrome"),
            extensions: Some("brave://extensions"),
            settings: Some("brave://settings/"),
            developer_mode: Some("top right"),
            store: Some("Press Add to Brave, then Add extension."),
            private: Private { word: "Private", allow: "Allow in Private", key: "N", way: PrivateWay::Extension },
        }),
        windows: Some(Windows { exe: "brave.exe", data: &["BraveSoftware", "Brave-Browser", "User Data"] }),
    },
    Browser {
        id: "firefox",
        name: "Firefox",
        engine: Engine::Gecko,
        link: Link::Connector,
        pages: Pages::Windows,
        program: Some("firefox"),
        mac: Some(Mac {
            bundles: &["org.mozilla.firefox", "org.mozilla.firefoxdeveloperedition", "org.mozilla.nightly"],
            app: "Firefox",
            data: Some("Firefox"),
            hosts: Some("Mozilla"),
            extensions: Some("about:addons"),
            settings: None,
            developer_mode: None,
            store: None,
            private: Private {
                word: "Private",
                allow: "Run in Private Windows",
                key: "P",
                way: PrivateWay::MenuOrStart,
            },
        }),
        windows: None,
    },
];

/// The browser of an item, a space or a setting that names none, or one Margin doesn't know: the first Margin worked in,
/// as every library saved since has it.
pub const DEFAULT: &str = ALL[0].id;

/// A browser by its id.
pub fn get(id: &str) -> Option<&'static Browser> {
    ALL.iter().find(|b| b.id == id)
}

pub fn known(id: &str) -> bool {
    get(id).is_some()
}

/// Its name as Margin says it; an id Margin doesn't know: the default's.
pub fn name(id: &str) -> &'static str {
    get(id).unwrap_or(&ALL[0]).name
}

/// Its web items are tabs of one window per profile ([`Pages::Tabs`]); else each has a window of its own.
pub fn tabbed(id: &str) -> bool {
    get(id).is_some_and(|b| b.pages == Pages::Tabs)
}

/// Its copies reach the app through the connector ([`Link::Connector`]).
pub fn by_connector(id: &str) -> bool {
    get(id).is_some_and(|b| b.link == Link::Connector)
}

/// The Mac's bundle id its pages are shown with: the everyday edition's.
pub fn mac_bundle(id: &str) -> Option<&'static str> {
    get(id)?.mac?.bundles.first().copied()
}

/// How its private windows open on the Mac (None: not a browser there).
pub fn private(id: &str) -> Option<Private> {
    Some(get(id)?.mac?.private)
}

/// The browser a Mac app is, by its bundle id: one of its editions here exactly (not one Margin doesn't host pages in,
/// nor a web app it installed: `com.google.Chrome.app.…`).
pub fn of_mac_bundle(bundle: &str) -> Option<&'static Browser> {
    ALL.iter().find(|b| b.mac.is_some_and(|m| m.bundles.contains(&bundle)))
}

/// Any edition of a browser of that engine on the Mac (`com.google.Chrome`, `com.google.Chrome.canary`…).
pub fn is_mac_app_of(engine: Engine, bundle: &str) -> bool {
    ALL.iter()
        .filter(|b| b.engine == engine)
        .filter_map(|b| b.mac)
        .any(|m| m.bundles.iter().any(|its| bundle.starts_with(its)))
}

/// The browser a connector was started by, by its program's own name (`Microsoft Edge`, `msedge.exe`). One with no name
/// of its own here is another Chromium browser, its copy the same build as Chrome's: Chrome's.
pub fn of_program(program: &str) -> &'static Browser {
    let program = program.to_lowercase();
    ALL.iter()
        .find(|b| b.program.is_some_and(|p| program.contains(p)))
        .or_else(|| ALL.iter().find(|b| b.link == Link::Connector && b.program.is_none()))
        .unwrap_or(&ALL[0])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_row_is_its_own() {
        for (i, a) in ALL.iter().enumerate() {
            // (An id is a host id's prefix (`edge:<profile>`) and a key in the saved library.)
            assert!(!a.id.is_empty() && a.id.bytes().all(|c| c.is_ascii_lowercase()), "{}", a.id);
            for b in &ALL[i + 1..] {
                assert_ne!(a.id, b.id);
                assert_ne!(a.name, b.name);
                assert!(a.program.is_none() || a.program != b.program, "{} and {}", a.id, b.id);
                if let (Some(a), Some(b)) = (a.mac, b.mac) {
                    assert!(a.bundles.iter().all(|x| !b.bundles.contains(x)));
                }
                if let (Some(a), Some(b)) = (a.windows, b.windows) {
                    assert_ne!(a.exe, b.exe);
                }
            }
            assert!(a.mac.is_none_or(|m| !m.bundles.is_empty()), "{}: a Mac browser has a bundle id", a.id);
            assert!(a.mac.is_some() || a.windows.is_some(), "{}: hosted somewhere", a.id);
        }
    }

    /// What libraries, settings and copies have saved and say (docs/PROTOCOL.md): these ids never change.
    #[test]
    fn the_ids_saved_so_far() {
        for id in ["safari", "chrome", "edge", "brave", "firefox"] {
            assert!(known(id), "{id}");
        }
        assert_eq!(DEFAULT, "safari");
        assert!(!known("Safari") && !known(""));
    }

    #[test]
    fn what_a_browser_does() {
        assert!(tabbed("safari") && !by_connector("safari"));
        for id in ["chrome", "edge", "brave", "firefox"] {
            assert!(!tabbed(id) && by_connector(id), "{id}");
        }
        // (One Margin doesn't know: neither, and called by the default's name.)
        assert!(!tabbed("opera") && !by_connector("opera"));
        assert_eq!((name("edge"), name("opera")), ("Edge", "Safari"));
    }

    /// Who takes Margin from a folder takes it from the Chrome Web Store too, and nobody else does.
    #[test]
    fn the_store_is_for_the_chromium_ones() {
        for b in ALL.iter() {
            let Some(mac) = b.mac else { continue };
            assert_eq!(
                (mac.store.is_some(), mac.developer_mode.is_some()),
                (b.engine == Engine::Chromium, mac.store.is_some()),
                "{}",
                b.id
            );
        }
    }

    #[test]
    fn a_private_window_never_by_a_switch_that_could_open_a_normal_one() {
        let of = |id: &str| private(id).map(|p| (p.word, p.key, p.way));
        assert_eq!(of("safari"), Some(("Private", "N", PrivateWay::Menu)));
        assert_eq!(of("chrome"), Some(("Incognito", "N", PrivateWay::Extension)));
        assert_eq!(of("edge"), Some(("InPrivate", "N", PrivateWay::Extension)));
        assert_eq!(of("brave"), Some(("Private", "N", PrivateWay::Extension)));
        assert_eq!(
            of("firefox"),
            Some(("Private", "P", PrivateWay::MenuOrStart)),
            "its ⇧⌘N opens the last closed window"
        );
        assert_eq!(of("opera"), None);
        let allow = |id: &str| private(id).map(|p| p.allow);
        assert_eq!(allow("safari"), Some("Allow in Private Browsing"));
        assert_eq!(allow("chrome"), Some("Allow in Incognito"));
        assert_eq!(allow("edge"), Some("Allow in InPrivate"));
        assert_eq!(allow("brave"), Some("Allow in Private"));
        assert_eq!(allow("firefox"), Some("Run in Private Windows"));
        for b in ALL.iter().filter(|b| b.engine == Engine::Chromium) {
            assert_ne!(b.mac.map(|m| m.private.way), Some(PrivateWay::MenuOrStart), "{}", b.id);
        }
    }

    #[test]
    fn who_started_a_connector() {
        for (program, id) in [
            ("Google Chrome", "chrome"),
            ("chrome.exe", "chrome"),
            ("Microsoft Edge", "edge"),
            ("Microsoft Edge Canary", "edge"),
            ("msedge.exe", "edge"),
            ("firefox", "firefox"),
            ("Brave Browser", "brave"),
            ("Brave Browser Nightly", "brave"),
            ("brave.exe", "brave"),
            ("Vivaldi", "chrome"),
            ("", "chrome"),
        ] {
            assert_eq!(of_program(program).id, id, "{program}");
        }
    }

    #[test]
    fn a_browsers_editions_on_the_mac() {
        assert_eq!(mac_bundle("chrome"), Some("com.google.Chrome"));
        assert_eq!((mac_bundle("brave"), mac_bundle("vivaldi")), (Some("com.brave.Browser"), None));
        let of = |bundle: &str| of_mac_bundle(bundle).map(|b| b.id);
        assert_eq!((of("com.microsoft.edgemac"), of("org.mozilla.firefox")), (Some("edge"), Some("firefox")));
        assert_eq!((of("com.google.Chrome.beta"), of("com.google.Chrome.app.abc"), of("com.a")), (None, None, None));
        for bundle in
            ["com.google.Chrome", "com.google.Chrome.canary", "com.microsoft.edgemac.Dev", "com.brave.Browser.beta"]
        {
            assert!(is_mac_app_of(Engine::Chromium, bundle), "{bundle}");
        }
        for bundle in ["com.apple.Safari", "org.mozilla.firefox", "com.google.drivefs", ""] {
            assert!(!is_mac_app_of(Engine::Chromium, bundle), "{bundle}");
        }
    }
}
