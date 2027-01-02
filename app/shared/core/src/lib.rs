//! Margin's OS-neutral shell logic (docs/windows/BRIEF.md, "The plan"): everything of Margin.app that doesn't touch
//! the OS, ported from app/platforms/macos/shell/ and tested on any OS. Each module names the Swift file it follows.

// The browsers Margin works with, one table (app/engines/browsers).
pub use margin_browsers as browsers;

pub mod geometry;
pub mod json;
pub mod system;
pub mod time;

// The link: the copies' WebSockets on every OS, the one copy of its rules (the Mac's through margin-ffi's link object:
// `link_hub`, which keeps each link's `mirror`).
pub mod chunks;
pub mod link;
pub mod link_hub;
pub mod mirror;
pub mod protocol;
pub mod relay;
pub mod socket;
pub mod websocket;

// The lasting data and the imported themes (the Mac's through margin-ffi: DataSets.swift, BrowserProfiles.swift,
// ThemeStore.swift are its wrappers).
pub mod data;

// What a press over Margin's window passes through to (PassThrough.swift).
pub mod passthrough;

// Keys (Shortcuts.swift).
pub mod shortcuts;

// The hosting core (HostEngine.swift's decisions: layout, window kinds, the reconciler, the loop guard, the causes,
// the routes), sans IO: docs/ARCHITECTURE-PLAN.md.
pub mod host;

// The apps Margin offers in its palette (AppCatalog.swift's scan and json): one list by one rule, every OS.
pub mod apps;

// The windows a browser's copy makes and drives for the app (hosted.ts's requests), any browser, any OS.
pub mod hosted_browser;

// The session (HostedSession.swift's flows as async steps, docs/CORE-REFACTOR.md step 3): the library's items shown in
// Margin's windows, its executor, ports and commands.
pub mod session;

// Margin's own window's page (MarginWindowController.swift's decisions, docs/CORE-REFACTOR.md step 3 part 11): its
// page card's state, the holes and the ground, in front of what it hosts, the page area; one per Margin window.
pub mod page;

// The library's edit rules (library.ts over model.ts, docs/CORE-REFACTOR.md step 4): the JavaScript semantics they
// rely on first (`library::js`).
pub mod library;

// Bringing a person's things from another browser: its files' bytes in, a plan, the library's changes out, and the way
// back.
pub mod bring;

// The Brief (docs/BRIEF.md): what happened across the person's work, grouped into efforts; its data and rules (step 1:
// no AI, no UI).
pub mod brief;

// Ask Margin: the chat as a machine (what happened in, what to do out), the steps an AI may ask for, one wire per AI.
pub mod chat;

// Margin's own updates: versions, channels, when to look and what to say (each app does the rest).
pub mod updates;
