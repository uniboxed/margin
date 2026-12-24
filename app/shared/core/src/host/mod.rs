//! The hosting core (docs/ARCHITECTURE-PLAN.md): the brain that decides where every hosted app's windows go, the same
//! on every OS. Each OS's shell keeps only the calls that read and move windows (its adapter); everything that
//! decides is here, sans IO, tested on any OS.
//!
//! - `layout`: where a hosted window goes (the page area, a Space's edge reservation, a tile's rect, a minimum size).
//! - `layout_run`: a layout applied: the order of its steps (main first, the held laid out again, the dropped parked).
//! - `kinds`: every window's kind, by what it does (main, auxiliary, dialog, strip, leftover, helper, transient).
//! - `choice`: which of an app's windows is hosted.
//! - `reconciler`: what each host should be against what's seen, and the corrections between.
//! - `guard`: the loop guard: the same reaction three times within 5 s stops that host.
//! - `routes`: tiles, members, window mode, and the way down for an app that keeps fighting its route.
//! - `front`: which window of the hosted app the person opened is let in front of Margin's window.
//! - `close`: a host's close: what's given back, whether its app is quit, what the marker keeps of an unfinished one.
//! - `evidence`: that a host is shown where it should be, and the reads that say it isn't, counted.
//! - `closing`: a host's close and Margin's quit as runs (each step's decision at its point, every host at once).
//! - `acquire`: the window an app is hosted by, found (the evidence's order and its time gates, the reopen ladder).
//! - `launch`: an app made ready: its running instance reused, or started once its held keys are let go.
//! - `exits`: an app's exit and its pid used again (the same launch), the apps a row's close asked to quit.
//! - `driver`: the reconcile loop against an OS's adapter (`HostAdapter`): what every OS shares of the steady state.
//! - `show`: a host shown in window mode, and what a failed show or open does.
//! - `recovery`: after a crash, the marker's records still ours and each one's action, its apps quit together.
//! - `waits`: how long the engine waits for each thing it asks of the OS (caps, never sleeps).
//! - `api`: the parts a shell that isn't Rust asks for (which window to host, the waits), behind one JSON call.

pub mod acquire;
pub mod api;
pub mod browser_start;
pub mod choice;
pub mod close;
pub mod closing;
pub mod driver;
pub mod evidence;
pub mod exits;
pub mod front;
pub mod guard;
pub mod keys;
pub mod kinds;
pub mod launch;
pub mod layout;
pub mod layout_run;
pub mod presentation;
pub mod reconciler;
pub mod recovery;
pub mod routes;
pub mod show;
pub mod waits;
