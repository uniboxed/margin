//! Where a person's things can be brought from ([`SOURCES`]): the browsers Margin shows pages with, and others it only
//! reads once, at the person's word. The one place in the app that names the others, as [`crate::ALL`] is for the five:
//! shared code asks a row what it has and how it's read (margin-core's `bring`), never which browser it is.
//!
//! A row's [`Way`] is one word on purpose. Each rests on what macOS or that browser allows today: when that changes,
//! the word changes and nothing else.

/// How its things are had.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Way {
    /// Its files are read at once: macOS doesn't guard them.
    File,
    /// macOS keeps its folder shut: the person picks it in macOS's own window first, and only then is anything read (a
    /// try before is what sets off macOS's notice).
    Folder,
    /// Margin's extension in it asks the browser's own question.
    Browser,
    /// Only a bookmarks file the person saved from it. (Always possible, whatever the way.)
    Saved,
}

impl Way {
    /// The word the page gets.
    pub const fn name(self) -> &'static str {
        match self {
            Way::File => "file",
            Way::Folder => "folder",
            Way::Browser => "browser",
            Way::Saved => "none",
        }
    }
}

/// What it has for Margin.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Brings {
    /// A whole sidebar: spaces, pinned tabs, folders, favorites, open tabs.
    Sidebar,
    Bookmarks,
}

impl Brings {
    pub const fn name(self) -> &'static str {
        match self {
            Brings::Sidebar => "sidebar",
            Brings::Bookmarks => "bookmarks",
        }
    }
}

/// How its files are written: margin-core has one reader for each (`bring/read`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Format {
    /// `StorableSidebar.json`.
    ArcSidebar,
    /// `zen-sessions.jsonlz4`.
    ZenSession,
    /// `Bookmarks`, one per profile, as every browser built on Chromium has it.
    ChromiumBookmarks,
    /// `places.sqlite`.
    FirefoxPlaces,
    /// `Bookmarks.plist`.
    SafariBookmarks,
    /// `session.json`.
    ArdiaSession,
    /// `sidebar.json`.
    CraSidebar,
    /// `Bookmarks.sqlite`.
    DuckDuckGoBookmarks,
}

/// It on the Mac. (Windows' own comes beside this one with its part.)
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SourceMac {
    /// Its bundle ids, to know from macOS whether it's there: nothing of its own is touched for that.
    pub bundles: &'static [&'static str],
    /// The folder its files are in, under ~/Library.
    pub folder: &'static str,
    /// macOS keeps that folder shut: one of the browsers it does that for (its own list: Safari, Chrome, Edge, Brave and
    /// Firefox on 27.3), or an app that lives in a container.
    pub guarded: bool,
    /// Offered when only that folder is left of it: many throw the app away and keep what was in it.
    pub left_behind: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Source {
    /// Its name in the record of what was brought: saved, so never changed. One of the five has the id it has there.
    pub id: &'static str,
    /// Its name as Margin says it.
    pub name: &'static str,
    pub brings: Brings,
    pub way: Way,
    pub format: Format,
    pub mac: SourceMac,
}

impl Source {
    pub fn download(&self) -> Option<&'static str> {
        match self.id {
            "chrome" => Some("https://www.google.com/chrome/"),
            "edge" => Some("https://www.microsoft.com/edge/download"),
            "firefox" => Some("https://www.mozilla.org/firefox/new/"),
            "brave" => Some("https://brave.com/download/"),
            _ => None,
        }
    }

    pub fn locked_pins(&self) -> bool {
        self.id == "dia"
    }
}

/// Every source, in the order the page lists them (the Mac's default browser goes before the ones with bookmarks only).
pub const SOURCES: &[Source] = &[
    Source {
        id: "arc",
        name: "Arc",
        brings: Brings::Sidebar,
        way: Way::File,
        format: Format::ArcSidebar,
        mac: SourceMac {
            bundles: &["company.thebrowser.Browser"],
            folder: "Application Support/Arc",
            guarded: false,
            left_behind: true,
        },
    },
    Source {
        id: "zen",
        name: "Zen",
        brings: Brings::Sidebar,
        way: Way::File,
        format: Format::ZenSession,
        mac: SourceMac {
            bundles: &["app.zen-browser.zen"],
            folder: "Application Support/zen",
            guarded: false,
            left_behind: true,
        },
    },
    Source {
        id: "ardia",
        name: "Ardia",
        brings: Brings::Sidebar,
        way: Way::File,
        format: Format::ArdiaSession,
        mac: SourceMac {
            bundles: &["com.ardia.browser"],
            folder: "Application Support/com.ardia.browser",
            guarded: false,
            left_behind: true,
        },
    },
    Source {
        id: "cra",
        name: "Cra",
        brings: Brings::Sidebar,
        way: Way::File,
        format: Format::CraSidebar,
        mac: SourceMac {
            bundles: &["dk.kildahl.cra"],
            folder: "Application Support/Cra",
            guarded: false,
            left_behind: true,
        },
    },
    Source {
        id: "safari",
        name: "Safari",
        brings: Brings::Bookmarks,
        way: Way::Folder,
        format: Format::SafariBookmarks,
        mac: SourceMac { bundles: &["com.apple.Safari"], folder: "Safari", guarded: true, left_behind: false },
    },
    Source {
        id: "chrome",
        name: "Chrome",
        brings: Brings::Bookmarks,
        way: Way::Folder,
        format: Format::ChromiumBookmarks,
        mac: SourceMac {
            bundles: &["com.google.Chrome"],
            folder: "Application Support/Google/Chrome",
            guarded: true,
            left_behind: false,
        },
    },
    Source {
        id: "edge",
        name: "Edge",
        brings: Brings::Bookmarks,
        way: Way::Folder,
        format: Format::ChromiumBookmarks,
        mac: SourceMac {
            bundles: &["com.microsoft.edgemac"],
            folder: "Application Support/Microsoft Edge",
            guarded: true,
            left_behind: false,
        },
    },
    Source {
        id: "brave",
        name: "Brave",
        brings: Brings::Bookmarks,
        way: Way::Folder,
        format: Format::ChromiumBookmarks,
        mac: SourceMac {
            bundles: &["com.brave.Browser"],
            folder: "Application Support/BraveSoftware/Brave-Browser",
            guarded: true,
            left_behind: false,
        },
    },
    Source {
        id: "firefox",
        name: "Firefox",
        brings: Brings::Bookmarks,
        way: Way::Folder,
        format: Format::FirefoxPlaces,
        mac: SourceMac {
            bundles: &["org.mozilla.firefox"],
            folder: "Application Support/Firefox",
            guarded: true,
            left_behind: false,
        },
    },
    Source {
        id: "dia",
        name: "Dia",
        brings: Brings::Bookmarks,
        way: Way::File,
        format: Format::ChromiumBookmarks,
        mac: SourceMac {
            bundles: &["company.thebrowser.dia"],
            folder: "Application Support/Dia/User Data",
            guarded: false,
            left_behind: true,
        },
    },
    Source {
        id: "helium",
        name: "Helium",
        brings: Brings::Bookmarks,
        way: Way::File,
        format: Format::ChromiumBookmarks,
        mac: SourceMac {
            bundles: &["net.imput.helium"],
            folder: "Application Support/net.imput.helium",
            guarded: false,
            left_behind: false,
        },
    },
    Source {
        id: "vivaldi",
        name: "Vivaldi",
        brings: Brings::Bookmarks,
        way: Way::File,
        format: Format::ChromiumBookmarks,
        mac: SourceMac {
            bundles: &["com.vivaldi.Vivaldi"],
            folder: "Application Support/Vivaldi",
            guarded: false,
            left_behind: false,
        },
    },
    Source {
        id: "comet",
        name: "Comet",
        brings: Brings::Bookmarks,
        way: Way::File,
        format: Format::ChromiumBookmarks,
        mac: SourceMac {
            bundles: &["ai.perplexity.comet"],
            folder: "Application Support/Comet",
            guarded: false,
            left_behind: false,
        },
    },
    Source {
        id: "opera",
        name: "Opera",
        brings: Brings::Bookmarks,
        way: Way::File,
        format: Format::ChromiumBookmarks,
        mac: SourceMac {
            bundles: &["com.operasoftware.Opera"],
            folder: "Application Support/com.operasoftware.Opera",
            guarded: false,
            left_behind: false,
        },
    },
    Source {
        id: "operagx",
        name: "Opera GX",
        brings: Brings::Bookmarks,
        way: Way::File,
        format: Format::ChromiumBookmarks,
        mac: SourceMac {
            bundles: &["com.operasoftware.OperaGX"],
            folder: "Application Support/com.operasoftware.OperaGX",
            guarded: false,
            left_behind: false,
        },
    },
    Source {
        id: "atlas",
        name: "ChatGPT Atlas",
        brings: Brings::Bookmarks,
        way: Way::File,
        format: Format::ChromiumBookmarks,
        mac: SourceMac {
            bundles: &["com.openai.atlas"],
            folder: "Application Support/com.openai.atlas/browser-data/host",
            guarded: false,
            left_behind: false,
        },
    },
    Source {
        id: "duckduckgo",
        name: "DuckDuckGo",
        brings: Brings::Bookmarks,
        way: Way::Folder,
        format: Format::DuckDuckGoBookmarks,
        mac: SourceMac {
            bundles: &["com.duckduckgo.macos.browser"],
            folder: "Containers/com.duckduckgo.macos.browser/Data/Library/Application Support",
            guarded: true,
            left_behind: false,
        },
    },
    Source {
        id: "chromium",
        name: "Chromium",
        brings: Brings::Bookmarks,
        way: Way::File,
        format: Format::ChromiumBookmarks,
        mac: SourceMac {
            bundles: &["org.chromium.Chromium", "io.ungoogled-software.ungoogled-chromium"],
            folder: "Application Support/Chromium",
            guarded: false,
            left_behind: false,
        },
    },
    Source {
        id: "librewolf",
        name: "LibreWolf",
        brings: Brings::Bookmarks,
        way: Way::File,
        format: Format::FirefoxPlaces,
        mac: SourceMac {
            bundles: &["net.librewolf.librewolf"],
            folder: "Application Support/librewolf",
            guarded: false,
            left_behind: false,
        },
    },
    Source {
        id: "waterfox",
        name: "Waterfox",
        brings: Brings::Bookmarks,
        way: Way::File,
        format: Format::FirefoxPlaces,
        mac: SourceMac {
            bundles: &["net.waterfox.waterfox"],
            folder: "Application Support/Waterfox",
            guarded: false,
            left_behind: false,
        },
    },
    Source {
        id: "floorp",
        name: "Floorp",
        brings: Brings::Bookmarks,
        way: Way::File,
        format: Format::FirefoxPlaces,
        mac: SourceMac {
            bundles: &["app.floorp.Floorp"],
            folder: "Application Support/Floorp",
            guarded: false,
            left_behind: false,
        },
    },
];

/// A source by its id.
pub fn source(id: &str) -> Option<&'static Source> {
    SOURCES.iter().find(|s| s.id == id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{ALL, get, known};

    #[test]
    fn every_row_is_its_own() {
        for (i, a) in SOURCES.iter().enumerate() {
            // (An id begins the id of everything that came from it: `arc:…`.)
            assert!(!a.id.is_empty() && a.id.bytes().all(|c| c.is_ascii_lowercase()), "{}", a.id);
            assert!(!a.mac.bundles.is_empty() && !a.mac.folder.is_empty(), "{}", a.id);
            assert!(!a.mac.folder.starts_with('/') && !a.mac.folder.contains(".."), "{}: under ~/Library", a.id);
            for b in &SOURCES[i + 1..] {
                assert_ne!(a.id, b.id);
                assert_ne!(a.name, b.name);
                assert_ne!(a.mac.folder, b.mac.folder);
                assert!(a.mac.bundles.iter().all(|x| !b.mac.bundles.contains(x)));
            }
            assert_eq!(source(a.id), Some(a));
        }
        assert_eq!(source("file"), None, "a bookmarks file's own word is no source's");
    }

    #[test]
    fn the_browsers_margin_shows_pages_with_say_the_same_in_both_tables() {
        for b in ALL {
            let Some(s) = source(b.id) else { panic!("{} can't be brought from", b.id) };
            assert_eq!(s.name, b.name);
            let mac = b.mac.expect("on the Mac");
            assert_eq!(s.mac.bundles.first(), mac.bundles.first(), "{}: its everyday edition", b.id);
            if let Some(data) = mac.data {
                assert_eq!(s.mac.folder, format!("Application Support/{data}"));
            }
        }
        for s in SOURCES.iter().filter(|s| !known(s.id)) {
            assert!(get(s.id).is_none() && ALL.iter().all(|b| b.name != s.name), "{}", s.id);
        }
    }

    #[test]
    fn a_folder_macos_guards_is_never_read_unasked() {
        for s in SOURCES {
            assert!(!(s.mac.guarded && s.way == Way::File), "{}: the person picks it first", s.id);
            assert!(!(s.mac.guarded && s.mac.left_behind), "{}: not looked for either", s.id);
        }
        let words: Vec<&str> = [Way::File, Way::Folder, Way::Browser, Way::Saved].map(Way::name).to_vec();
        assert_eq!(words, ["file", "folder", "browser", "none"]);
        assert_eq!((Brings::Sidebar.name(), Brings::Bookmarks.name()), ("sidebar", "bookmarks"));
    }
}
