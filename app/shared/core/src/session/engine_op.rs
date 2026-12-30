//! The window engine's operations, as the session asks them of an OS's shell (`Command::Engine`): one list, matched whole
//! by each (the Mac's HostedSession.swift `start`, Windows' hosted/engine.rs `op`), so an operation added here is carried
//! out or answered as not there in every shell before it compiles (docs/EXTENDING.md).

macro_rules! operations {
    ($($(#[$doc:meta])* $variant:ident = $name:literal,)*) => {
        #[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
        pub enum EngineOp {
            $($(#[$doc])* $variant,)*
        }

        impl EngineOp {
            pub const ALL: &[EngineOp] = &[$(EngineOp::$variant,)*];

            /// Its name in a command's JSON (the Mac's shell).
            pub const fn name(self) -> &'static str {
                match self {
                    $(EngineOp::$variant => $name,)*
                }
            }
        }
    };
}

operations! {
    /// `{ target, placement, space, window, item }` → `{ shown, placed }` or `{ failed, why }`.
    Open = "open",
    /// `{ host }` → as `Open`'s.
    Show = "show",
    /// `{ why }`: the shown window put out of sight.
    ParkShown = "parkShown",
    /// `{ window }`: to that Margin window's Desktop: what's shown there is what's shown from here on, what was stays in view
    /// on its own.
    Turn = "turn",
    /// `{ window }`: what's in view in a Margin window on another Desktop isn't shown there any more.
    Leave = "leave",
    /// `{ host }`: its window isn't Margin's any more, where it is: the same page comes in another one.
    Forget = "forget",
    /// `{ host }`: its window (an app Margin started: the app) closed.
    Close = "close",
    /// `{ main, mainRect, extras: [{ target, role, rect }], focused, placement, window, space }` →
    /// `{ results: [[host, result, said]] }` (`said`: the result as the shell writes it).
    SetLayout = "setLayout",
    /// `{ placement, rects? }` → `{ placed }`.
    PageRectChanged = "pageRectChanged",
    /// `{ host, fronted }` → `{ focused }`: a visible host given the keyboard.
    Focus = "focus",
    /// `{ hosts }`: the pages of a browser's windows given the keyboard.
    FocusPages = "focusPages",
    /// `{ at }`: the shown app brought to the front.
    ActivateShown = "activateShown",
    /// `{ token }`: what a pick kept on screen let go.
    ReleaseScreen = "releaseScreen",
    /// `{ bundle }` → `{ started }`: a browser started behind Margin's window.
    Start = "start",
    /// `{ target, window, space }` → as `Open`'s, at that window's launcher's page area.
    Prepare = "prepare",
    /// `{ target }` → `{ restored }` or `{ why }`: an app's minimized window brought back.
    Restore = "restore",
    /// `{ from, to }` → `{ renamed }`: a hosted window under another item's id, where it is.
    Rename = "rename",
    /// `{ host, bounds, title }`: a hosted item's own window (a sign-in page's) looked for, then kept with its item.
    OwnWindow = "ownWindow",
}

/// (The tests write an operation by its name.)
#[cfg(test)]
impl PartialEq<str> for EngineOp {
    fn eq(&self, name: &str) -> bool {
        self.name() == name
    }
}

#[cfg(test)]
impl From<&str> for EngineOp {
    fn from(name: &str) -> EngineOp {
        *EngineOp::ALL.iter().find(|op| op.name() == name).unwrap_or_else(|| panic!("no engine operation {name}"))
    }
}
