//! Margin's keys as the app's own hot keys (app/platforms/macos/shell/Shortcuts.swift; PLAN.md §6, docs/PROTOCOL.md "Keys"): a key
//! registered so never reaches the browser, so they're held only while a linked browser is the active app and its
//! front window has Margin's overlay, and let go the moment it isn't (another app in front must get its own keys).
//!
//! The keys: next and previous tab and space (the window's copy's `navigate`, or across profiles the app's switch:
//! `across.rs`), the palette (opened in the front window's overlay, which then takes the typing), the sidebar's
//! show/hide key, and a new Margin window (docs/BROWSER-WINDOWS.md §5). A held tab or space key repeats at the OS's key
//! repeat, each repeat marked as one (requested 2026-11-05): the copy takes repeats like presses, and a repeat never
//! starts a switch to another profile's space. Which combinations: while Margin hosts (the Mac, Windows' `--hosted`),
//! Margin's own settings, the ones its Settings page edits ([`settings_bindings`]); in Windows' overlay shell
//! (`shell/`), the copy's Settings shortcuts (the `keys` message). With none said, the defaults for the OS
//! ([`defaults`]).
//!
//! Combinations are written as the extension's Settings write them (`extension/shared/shortcuts.ts`): modifiers
//! `Ctrl`, `Alt`, `Shift`, `Meta`, then a `KeyboardEvent.code` (`Ctrl+Meta+ArrowDown`, `Alt+KeyS`). A `code` is a
//! key's place on the keyboard, not its character, so Option+K still matches on the Mac.
//!
//! Left out (the shell's): registering a hot key with the OS (Carbon's `RegisterEventHotKey` on the Mac,
//! `RegisterHotKey` on Windows) behind [`HotKeyRegistrar`], and the Mac's quit guard (⌘Q held while windows are
//! parked: parking is the Mac's).
//!
//! **`Meta` on Windows (decided here).** Settings write `event.metaKey` as `Meta`, and Chrome and Edge on Windows
//! set `metaKey` for the Windows key, so a combination recorded in Settings on Windows means what it says: `Meta` is
//! the Windows key there (registered with `MOD_WIN`; most Windows-key combinations are the system's, and are then
//! reported unavailable). But some combinations reach the app written for the Mac whatever the OS: the copy always
//! sends `Meta+KeyT` for the palette (`background/link.ts keyBindings`), and its built-in navigation defaults are the
//! Mac's (`shared/capabilities.ts`: `Ctrl+Meta+Arrow…`, Safari's `Alt+Meta+Arrow…`). Mapping every `Meta` to `Ctrl`
//! would make those `Ctrl+Arrow…` (the text keys of every Windows app) and break a Windows recording. So on Windows
//! only those Mac-written combinations, for the command they're written for ([`mac_written`]), are taken as that
//! command's Windows default; everything else is as written. When the extension gets Windows defaults of its own
//! (the Chromium link), this stays harmless: they're taken as written.

use crate::browsers;
use crate::time::Secs;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fmt;
use std::hash::Hash;

/// The OS Margin runs on: whose keys these are, and what a page's hello says.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[cfg_attr(test, derive(Default))]
pub enum Os {
    #[cfg_attr(test, default)]
    MacOs,
    Windows,
}

impl Os {
    /// Its name in a page's hello (`platform.os`).
    pub const fn page_name(self) -> &'static str {
        match self {
            Os::MacOs => "mac",
            Os::Windows => "windows",
        }
    }
}

/// What a key does (Swift `AppCommand`), in its order (`ALL`): a combination two commands name goes to the first.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum AppCommand {
    NextTab,
    PrevTab,
    NextSpace,
    PrevSpace,
    Palette,
    ToggleSidebar,
    /// A Margin window of its own (docs/BROWSER-WINDOWS.md §5).
    NewWindow,
    CopyUrl,
    FocusAddress,
    TogglePin,
    ReopenArchived,
    /// Quick Tab (its key's name kept from when it was "Little Arc").
    LittleArc,
    AddSplit,
    Space1,
    Space2,
    Space3,
    Space4,
    Space5,
    Space6,
    Space7,
    Space8,
    Space9,
    Item1,
    Item2,
    Item3,
    Item4,
    Item5,
    Item6,
    Item7,
    Item8,
    Item9,
    /// A split's pane beside the focused one, focused (docs/FLEX-SPLIT.md step 4).
    FocusPaneLeft,
    FocusPaneRight,
    FocusPaneUp,
    FocusPaneDown,
    /// The focused pane of a split moved there: it and the pane there trade places.
    MovePaneLeft,
    MovePaneRight,
    MovePaneUp,
    MovePaneDown,
    /// Ask Smart Intelligence about what's shown (docs/BRIEF.md): the Mac's, and only while Ask is on (the shell's).
    /// Ask's own panel opened or closed instead, where there is one (page/features.rs `Ask`).
    AskIntelligence,
    /// The controls of the theme shown, and the list of its changes, in that panel (page/features.rs `ThemeChanges`).
    EditTheme,
    ThemeChanges,
    /// A browser's private window inside Margin (session/private.rs). Its default key given to another command is that
    /// one's.
    NewPrivateWindow,
    /// The toolbar shown or hidden in the theme drawn (app/shared/ui/toolbar-shown.ts). The last one, as the newest: its
    /// default key given to any other command is that one's.
    ToggleToolbar,
}

impl AppCommand {
    /// Built and on no OS yet, so without a key: none held, none in Settings, none taken from a person's own. Empty once
    /// the apps have `Feature::ThemeChanges` (the Mac's test of it, app/platforms/macos/ffi/src/features.rs).
    pub const LATER: &[AppCommand] = &[];

    pub const ALL: [AppCommand; 44] = [
        AppCommand::NextTab,
        AppCommand::PrevTab,
        AppCommand::NextSpace,
        AppCommand::PrevSpace,
        AppCommand::Palette,
        AppCommand::ToggleSidebar,
        AppCommand::NewWindow,
        AppCommand::CopyUrl,
        AppCommand::FocusAddress,
        AppCommand::TogglePin,
        AppCommand::ReopenArchived,
        AppCommand::LittleArc,
        AppCommand::AddSplit,
        AppCommand::Space1,
        AppCommand::Space2,
        AppCommand::Space3,
        AppCommand::Space4,
        AppCommand::Space5,
        AppCommand::Space6,
        AppCommand::Space7,
        AppCommand::Space8,
        AppCommand::Space9,
        AppCommand::Item1,
        AppCommand::Item2,
        AppCommand::Item3,
        AppCommand::Item4,
        AppCommand::Item5,
        AppCommand::Item6,
        AppCommand::Item7,
        AppCommand::Item8,
        AppCommand::Item9,
        AppCommand::FocusPaneLeft,
        AppCommand::FocusPaneRight,
        AppCommand::FocusPaneUp,
        AppCommand::FocusPaneDown,
        AppCommand::MovePaneLeft,
        AppCommand::MovePaneRight,
        AppCommand::MovePaneUp,
        AppCommand::MovePaneDown,
        AppCommand::AskIntelligence,
        AppCommand::EditTheme,
        AppCommand::ThemeChanges,
        AppCommand::NewPrivateWindow,
        AppCommand::ToggleToolbar,
    ];

    /// Its name in the `keys` message and the overlay's `command` push.
    pub fn name(self) -> &'static str {
        match self {
            AppCommand::NextTab => "next-tab",
            AppCommand::PrevTab => "prev-tab",
            AppCommand::NextSpace => "next-space",
            AppCommand::PrevSpace => "prev-space",
            AppCommand::Palette => "palette",
            AppCommand::ToggleSidebar => "toggle-sidebar",
            AppCommand::NewWindow => "new-window",
            AppCommand::CopyUrl => "copy-url",
            AppCommand::FocusAddress => "focus-address",
            AppCommand::TogglePin => "toggle-pin",
            AppCommand::ReopenArchived => "reopen-archived",
            AppCommand::LittleArc => "little-arc",
            AppCommand::AddSplit => "add-split",
            AppCommand::Space1 => "space-1",
            AppCommand::Space2 => "space-2",
            AppCommand::Space3 => "space-3",
            AppCommand::Space4 => "space-4",
            AppCommand::Space5 => "space-5",
            AppCommand::Space6 => "space-6",
            AppCommand::Space7 => "space-7",
            AppCommand::Space8 => "space-8",
            AppCommand::Space9 => "space-9",
            AppCommand::Item1 => "item-1",
            AppCommand::Item2 => "item-2",
            AppCommand::Item3 => "item-3",
            AppCommand::Item4 => "item-4",
            AppCommand::Item5 => "item-5",
            AppCommand::Item6 => "item-6",
            AppCommand::Item7 => "item-7",
            AppCommand::Item8 => "item-8",
            AppCommand::Item9 => "item-9",
            AppCommand::FocusPaneLeft => "focus-pane-left",
            AppCommand::FocusPaneRight => "focus-pane-right",
            AppCommand::FocusPaneUp => "focus-pane-up",
            AppCommand::FocusPaneDown => "focus-pane-down",
            AppCommand::MovePaneLeft => "move-pane-left",
            AppCommand::MovePaneRight => "move-pane-right",
            AppCommand::MovePaneUp => "move-pane-up",
            AppCommand::MovePaneDown => "move-pane-down",
            AppCommand::AskIntelligence => "ask-intelligence",
            AppCommand::EditTheme => "edit-theme",
            AppCommand::ThemeChanges => "theme-changes",
            AppCommand::NewPrivateWindow => "new-private-window",
            AppCommand::ToggleToolbar => "toggle-toolbar",
        }
    }

    pub fn parse(name: &str) -> Option<AppCommand> {
        Self::ALL.into_iter().find(|c| c.name() == name)
    }

    /// Held down, these run again at the key repeat (a hot key itself fires once).
    pub fn repeats(self) -> bool {
        matches!(self, AppCommand::NextTab | AppCommand::PrevTab | AppCommand::NextSpace | AppCommand::PrevSpace)
    }

    /// Margin's or a hosted browser's, never taken from a hosted app that isn't a browser (Terminal, Notes keep
    /// their own ⌘L, ⌘D, ⌘1–9, Mail its ⇧⌘D: [`held`]).
    pub fn browser_only(self) -> bool {
        matches!(
            self,
            AppCommand::CopyUrl
                | AppCommand::FocusAddress
                | AppCommand::TogglePin
                | AppCommand::ReopenArchived
                | AppCommand::ToggleToolbar
        ) || self.item_number().is_some()
    }

    /// A space key's number (space-1…9).
    pub fn space_number(self) -> Option<u32> {
        Self::number(self, AppCommand::Space1, AppCommand::Space9)
    }

    /// A sidebar row key's number (item-1…9).
    pub fn item_number(self) -> Option<u32> {
        Self::number(self, AppCommand::Item1, AppCommand::Item9)
    }

    fn number(command: AppCommand, first: AppCommand, last: AppCommand) -> Option<u32> {
        let at = |c: AppCommand| Self::ALL.iter().position(|x| *x == c);
        let (i, a, b) = (at(command)?, at(first)?, at(last)?);
        (a..=b).contains(&i).then(|| u32::try_from(i - a + 1).unwrap_or(0))
    }
}

/// A combination's modifiers, OS-neutral: `Meta` is ⌘ on the Mac and the Windows key on Windows.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct Modifiers(u8);

impl Modifiers {
    pub const CTRL: Modifiers = Modifiers(1);
    pub const ALT: Modifiers = Modifiers(2);
    pub const SHIFT: Modifiers = Modifiers(4);
    pub const META: Modifiers = Modifiers(8);
    pub const NONE: Modifiers = Modifiers(0);

    pub fn contains(self, m: Modifiers) -> bool {
        self.0 & m.0 == m.0
    }
    pub fn union(self, m: Modifiers) -> Modifiers {
        Modifiers(self.0 | m.0)
    }
    pub fn is_empty(self) -> bool {
        self.0 == 0
    }
    fn named(name: &str) -> Option<Modifiers> {
        match name {
            "Ctrl" => Some(Self::CTRL),
            "Alt" => Some(Self::ALT),
            "Shift" => Some(Self::SHIFT),
            "Meta" => Some(Self::META),
            _ => None,
        }
    }
    /// Carbon's modifier bits (`cmdKey` 0x100, `shiftKey` 0x200, `optionKey` 0x800, `controlKey` 0x1000), as the Mac's
    /// `RegisterEventHotKey` takes them.
    pub fn carbon(self) -> u32 {
        let mut out = 0;
        for (m, bit) in [(Self::META, 0x100), (Self::SHIFT, 0x200), (Self::ALT, 0x800), (Self::CTRL, 0x1000)] {
            if self.contains(m) {
                out |= bit;
            }
        }
        out
    }
    /// From Carbon's modifier bits (others ignored).
    pub fn from_carbon(bits: u32) -> Modifiers {
        let mut out = Self::NONE;
        for (m, bit) in [(Self::META, 0x100), (Self::SHIFT, 0x200), (Self::ALT, 0x800), (Self::CTRL, 0x1000)] {
            if bits & bit != 0 {
                out = out.union(m);
            }
        }
        out
    }
    /// `RegisterHotKey`'s `fsModifiers` (MOD_ALT 1, MOD_CONTROL 2, MOD_SHIFT 4, MOD_WIN 8), without MOD_NOREPEAT.
    pub fn windows(self) -> u32 {
        let mut out = 0;
        for (m, bit) in [(Self::ALT, 1), (Self::CTRL, 2), (Self::SHIFT, 4), (Self::META, 8)] {
            if self.contains(m) {
                out |= bit;
            }
        }
        out
    }
}

/// The keys Margin's hot keys can be, each with its PS/2 set-1 scan code (0xE0 prefixed in the high byte for the
/// extended ones) and its Mac virtual key code (Carbon's `kVK_*`). A `code` is a key's place, so the Windows shell gets
/// the key for the person's layout with `MapVirtualKeyW(scan, MAPVK_VSC_TO_VK_EX)`, as Carbon's `kVK_ANSI_*` are places
/// too. (The Mac's column is checked against Carbon's own constants by the app's tests.)
const KEYS: &[(&str, u16, u16)] = &[
    ("ArrowDown", 0xE050, 0x7D),
    ("ArrowUp", 0xE048, 0x7E),
    ("ArrowLeft", 0xE04B, 0x7B),
    ("ArrowRight", 0xE04D, 0x7C),
    ("KeyA", 0x1E, 0x00),
    ("KeyB", 0x30, 0x0B),
    ("KeyC", 0x2E, 0x08),
    ("KeyD", 0x20, 0x02),
    ("KeyE", 0x12, 0x0E),
    ("KeyF", 0x21, 0x03),
    ("KeyG", 0x22, 0x05),
    ("KeyH", 0x23, 0x04),
    ("KeyI", 0x17, 0x22),
    ("KeyJ", 0x24, 0x26),
    ("KeyK", 0x25, 0x28),
    ("KeyL", 0x26, 0x25),
    ("KeyM", 0x32, 0x2E),
    ("KeyN", 0x31, 0x2D),
    ("KeyO", 0x18, 0x1F),
    ("KeyP", 0x19, 0x23),
    ("KeyQ", 0x10, 0x0C),
    ("KeyR", 0x13, 0x0F),
    ("KeyS", 0x1F, 0x01),
    ("KeyT", 0x14, 0x11),
    ("KeyU", 0x16, 0x20),
    ("KeyV", 0x2F, 0x09),
    ("KeyW", 0x11, 0x0D),
    ("KeyX", 0x2D, 0x07),
    ("KeyY", 0x15, 0x10),
    ("KeyZ", 0x2C, 0x06),
    ("Space", 0x39, 0x31),
    ("F19", 0x6A, 0x50),
    ("Digit0", 0x0B, 0x1D),
    ("Digit1", 0x02, 0x12),
    ("Digit2", 0x03, 0x13),
    ("Digit3", 0x04, 0x14),
    ("Digit4", 0x05, 0x15),
    ("Digit5", 0x06, 0x17),
    ("Digit6", 0x07, 0x16),
    ("Digit7", 0x08, 0x1A),
    ("Digit8", 0x09, 0x1C),
    ("Digit9", 0x0A, 0x19),
    ("Enter", 0x1C, 0x24),
    ("Backquote", 0x29, 0x32),
    ("Minus", 0x0C, 0x1B),
    ("Equal", 0x0D, 0x18),
    ("BracketLeft", 0x1A, 0x21),
    ("BracketRight", 0x1B, 0x1E),
    ("Backslash", 0x2B, 0x2A),
    ("Semicolon", 0x27, 0x29),
    ("Quote", 0x28, 0x27),
    ("Comma", 0x33, 0x2B),
    ("Period", 0x34, 0x2F),
    ("Slash", 0x35, 0x2C),
    ("F1", 0x3B, 0x7A),
    ("F2", 0x3C, 0x78),
    ("F3", 0x3D, 0x63),
    ("F4", 0x3E, 0x76),
    ("F5", 0x3F, 0x60),
    ("F6", 0x40, 0x61),
    ("F7", 0x41, 0x62),
    ("F8", 0x42, 0x64),
    ("F9", 0x43, 0x65),
    ("F10", 0x44, 0x6D),
    ("F11", 0x57, 0x67),
    ("F12", 0x58, 0x6F),
];

/// One combination: its modifiers and a key's `code`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct Combo {
    code: &'static str,
    modifiers: Modifiers,
}

impl Combo {
    /// "Ctrl+Meta+ArrowDown" → the key and its modifiers; `None` if it isn't one: a key not known, no modifier,
    /// a modifier twice or not known, or only Shift (a bare or shifted key would take typing). As the Swift's: the
    /// parts aren't trimmed, and empty ones are skipped ("Meta++KeyT" is ⌘T).
    pub fn parse(text: &str) -> Option<Combo> {
        let parts: Vec<&str> = text.split('+').filter(|p| !p.is_empty()).collect();
        let (&last, mods) = parts.split_last()?;
        let code = KEYS.iter().find(|(c, _, _)| *c == last)?.0;
        if mods.is_empty() {
            return None;
        }
        let mut modifiers = Modifiers::NONE;
        for p in mods {
            let m = Modifiers::named(p)?;
            if modifiers.contains(m) {
                return None;
            }
            modifiers = modifiers.union(m);
        }
        let any = Modifiers::CTRL.union(Modifiers::ALT).union(Modifiers::META);
        if modifiers.0 & any.0 == 0 {
            return None;
        }
        Some(Combo { code, modifiers })
    }

    pub fn code(&self) -> &'static str {
        self.code
    }
    pub fn modifiers(&self) -> Modifiers {
        self.modifiers
    }
    /// Its key's set-1 scan code (0xE0 in the high byte for an extended key): see `KEYS`.
    pub fn scan_code(&self) -> u16 {
        KEYS.iter().find(|(c, _, _)| *c == self.code).map(|k| k.1).unwrap_or(0)
    }
    /// Its key's Mac virtual key code (Carbon's `kVK_*`): see `KEYS`.
    pub fn mac_key_code(&self) -> u16 {
        KEYS.iter().find(|(c, _, _)| *c == self.code).map(|k| k.2).unwrap_or(0)
    }
    /// The combination of a Mac key code and Carbon modifier bits (`None`: not one of `KEYS`, or not a combination
    /// [`Combo::parse`] would make).
    pub fn from_mac(key_code: u16, carbon: u32) -> Option<Combo> {
        let code = KEYS.iter().find(|k| k.2 == key_code)?.0;
        let modifiers = Modifiers::from_carbon(carbon);
        Combo::parse(&Combo { code, modifiers }.text())
    }
    /// As Settings write it, modifiers in their order (`Ctrl+Alt+Shift+Meta+Code`).
    pub fn text(&self) -> String {
        let mut out = String::new();
        for (m, name) in
            [(Modifiers::CTRL, "Ctrl"), (Modifiers::ALT, "Alt"), (Modifiers::SHIFT, "Shift"), (Modifiers::META, "Meta")]
        {
            if self.modifiers.contains(m) {
                out.push_str(name);
                out.push('+');
            }
        }
        out.push_str(self.code);
        out
    }
}

/// For the log, as the Swift's: "⌃⌥⇧⌘ArrowRight" (⌘ is the Windows key on Windows).
impl fmt::Display for Combo {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (m, s) in [(Modifiers::CTRL, "⌃"), (Modifiers::ALT, "⌥"), (Modifiers::SHIFT, "⇧"), (Modifiers::META, "⌘")]
        {
            if self.modifiers.contains(m) {
                f.write_str(s)?;
            }
        }
        f.write_str(self.code)
    }
}

/// The app's default combination for a command on an OS (`None`: the command isn't on that OS yet). macOS: exactly
/// the Mac app's own. **Windows: provisional, to be decided** (⌘ → Ctrl, ⌥ → Alt: tabs Ctrl+Alt+↓/↑, spaces
/// Ctrl+Alt+→/←, palette Ctrl+T, sidebar Alt+S, new window Ctrl+N). Open questions there: Ctrl+Alt is AltGr on many
/// European layouts, and some graphics drivers take Ctrl+Alt+arrows to rotate the screen; Ctrl+T and Ctrl+N are the
/// browser's own new tab and window, which Margin then takes only while it draws over the front window, as ⌘T on
/// the Mac. The Mac app's later commands (copy-url, focus-address, the pin, the archive, Quick Tab, Add Split, the
/// numbered space and row keys) have none on Windows until its hosted design decides them: the Windows shell's old
/// design binds none of them, whatever a copy sends ([`bindings_from`]).
pub fn default_for(command: AppCommand, os: Os) -> Option<&'static str> {
    if AppCommand::LATER.contains(&command) { None } else { planned(command, os) }
}

/// [`default_for`], with what's on no OS yet.
fn planned(command: AppCommand, os: Os) -> Option<&'static str> {
    use AppCommand as C;
    Some(match (os, command) {
        (Os::MacOs, C::NextTab) => "Alt+Meta+ArrowDown",
        (Os::MacOs, C::PrevTab) => "Alt+Meta+ArrowUp",
        (Os::MacOs, C::NextSpace) => "Alt+Meta+ArrowRight",
        (Os::MacOs, C::PrevSpace) => "Alt+Meta+ArrowLeft",
        (Os::MacOs, C::Palette) => "Meta+KeyT",
        (Os::MacOs, C::ToggleSidebar) => "Alt+KeyS",
        (Os::MacOs, C::NewWindow) => "Meta+KeyN",
        (Os::MacOs, C::CopyUrl) => "Shift+Meta+KeyC",
        (Os::MacOs, C::FocusAddress) => "Meta+KeyL",
        (Os::MacOs, C::TogglePin) => "Meta+KeyD",
        (Os::MacOs, C::ReopenArchived) => "Shift+Meta+KeyT",
        (Os::MacOs, C::LittleArc) => "Alt+Meta+KeyN",
        (Os::MacOs, C::AddSplit) => "Ctrl+Shift+Equal",
        (Os::MacOs, C::Space1) => "Ctrl+Digit1",
        (Os::MacOs, C::Space2) => "Ctrl+Digit2",
        (Os::MacOs, C::Space3) => "Ctrl+Digit3",
        (Os::MacOs, C::Space4) => "Ctrl+Digit4",
        (Os::MacOs, C::Space5) => "Ctrl+Digit5",
        (Os::MacOs, C::Space6) => "Ctrl+Digit6",
        (Os::MacOs, C::Space7) => "Ctrl+Digit7",
        (Os::MacOs, C::Space8) => "Ctrl+Digit8",
        (Os::MacOs, C::Space9) => "Ctrl+Digit9",
        (Os::MacOs, C::Item1) => "Meta+Digit1",
        (Os::MacOs, C::Item2) => "Meta+Digit2",
        (Os::MacOs, C::Item3) => "Meta+Digit3",
        (Os::MacOs, C::Item4) => "Meta+Digit4",
        (Os::MacOs, C::Item5) => "Meta+Digit5",
        (Os::MacOs, C::Item6) => "Meta+Digit6",
        (Os::MacOs, C::Item7) => "Meta+Digit7",
        (Os::MacOs, C::Item8) => "Meta+Digit8",
        (Os::MacOs, C::Item9) => "Meta+Digit9",
        (Os::MacOs, C::FocusPaneLeft) => "Ctrl+Alt+ArrowLeft",
        (Os::MacOs, C::FocusPaneRight) => "Ctrl+Alt+ArrowRight",
        (Os::MacOs, C::FocusPaneUp) => "Ctrl+Alt+ArrowUp",
        (Os::MacOs, C::FocusPaneDown) => "Ctrl+Alt+ArrowDown",
        (Os::MacOs, C::MovePaneLeft) => "Ctrl+Alt+Shift+ArrowLeft",
        (Os::MacOs, C::MovePaneRight) => "Ctrl+Alt+Shift+ArrowRight",
        (Os::MacOs, C::MovePaneUp) => "Ctrl+Alt+Shift+ArrowUp",
        (Os::MacOs, C::MovePaneDown) => "Ctrl+Alt+Shift+ArrowDown",
        (Os::MacOs, C::AskIntelligence) => "Ctrl+Meta+KeyI",
        (Os::MacOs, C::EditTheme) => "Ctrl+Meta+KeyE",
        (Os::MacOs, C::ThemeChanges) => "Ctrl+Shift+Meta+KeyE",
        (Os::MacOs, C::NewPrivateWindow) => "Shift+Meta+KeyN",
        (Os::MacOs, C::ToggleToolbar) => "Shift+Meta+KeyD",
        (Os::Windows, C::NextTab) => "Ctrl+Alt+ArrowDown",
        (Os::Windows, C::PrevTab) => "Ctrl+Alt+ArrowUp",
        (Os::Windows, C::NextSpace) => "Ctrl+Alt+ArrowRight",
        (Os::Windows, C::PrevSpace) => "Ctrl+Alt+ArrowLeft",
        (Os::Windows, C::Palette) => "Ctrl+KeyT",
        (Os::Windows, C::ToggleSidebar) => "Alt+KeyS",
        (Os::Windows, C::NewWindow) => "Ctrl+KeyN",
        (Os::Windows, _) => return None,
    })
}

/// Every command's default on an OS (the commands it has).
pub fn defaults(os: Os) -> Vec<(AppCommand, &'static str)> {
    AppCommand::ALL.into_iter().filter_map(|c| default_for(c, os).map(|d| (c, d))).collect()
}

/// The combinations a copy sends for a command written for the Mac whatever the OS (see the module's "`Meta` on
/// Windows"): the palette's `Meta+KeyT`, the extension's built-in navigation defaults (Chrome's and the manifest
/// commands' `Ctrl+Meta+Arrow…`, Safari's `Alt+Meta+Arrow…`), and the Mac app's ⌘N.
pub fn mac_written(command: AppCommand) -> &'static [&'static str] {
    match command {
        AppCommand::NextTab => &["Alt+Meta+ArrowDown", "Ctrl+Meta+ArrowDown"],
        AppCommand::PrevTab => &["Alt+Meta+ArrowUp", "Ctrl+Meta+ArrowUp"],
        AppCommand::NextSpace => &["Alt+Meta+ArrowRight", "Ctrl+Meta+ArrowRight"],
        AppCommand::PrevSpace => &["Alt+Meta+ArrowLeft", "Ctrl+Meta+ArrowLeft"],
        AppCommand::Palette => &["Meta+KeyT"],
        AppCommand::NewWindow => &["Meta+KeyN"],
        _ => &[],
    }
}

/// What Margin's Settings show and reset to on an OS (the page's hello `shortcuts`: page/hello.rs, shell/pages.rs;
/// app/shared/ui/settings-form.ts draws it): `defaults`, each command the OS has by its name, and its default;
/// `readAsDefault`, by command, the combinations a copy may have saved that the keys read as that default there
/// ([`bindings_from`]: on Windows, the Mac-written ones), so Settings shows the key that's held, not the text saved.
/// `reserved`: the menu's own combinations ([`reserved`]), which no field takes.
/// The one copy of the defaults the page gets: it has none of its own (tests/fixtures/shortcut-defaults.json ties
/// the extension's own copy, used while Margin.app isn't linked, to these).
pub fn settings_defaults(os: Os) -> serde_json::Value {
    let mut out = serde_json::Map::new();
    let mut read = serde_json::Map::new();
    for (command, combo) in defaults(os) {
        out.insert(command.name().into(), combo.into());
        let written: Vec<serde_json::Value> = match os {
            Os::Windows => mac_written(command).iter().filter(|t| **t != combo).map(|t| (*t).into()).collect(),
            Os::MacOs => Vec::new(),
        };
        if !written.is_empty() {
            read.insert(command.name().into(), written.into());
        }
    }
    let kept: Vec<_> =
        reserved(os).iter().map(|(combo, name)| serde_json::json!({ "combo": combo, "name": name })).collect();
    serde_json::json!({ "defaults": out, "readAsDefault": read, "reserved": kept })
}

/// The combinations of the menu's own commands on an OS (the Mac's: MarginWindow.swift `MarginMenu`, a quick window's
/// ⌘O), each with its name as the menu says it: a shortcut recorded in Settings can't be one of them. A hot key of
/// Margin's comes before every app's menu, so Copy or Quit taken for one would be gone in all of them.
pub fn reserved(os: Os) -> &'static [(&'static str, &'static str)] {
    match os {
        Os::MacOs => &[
            ("Meta+KeyN", "New Window"),
            ("Meta+KeyW", "Close Tab"),
            ("Shift+Meta+KeyW", "Close Window"),
            ("Meta+KeyQ", "Quit"),
            ("Alt+Meta+KeyQ", "Quit"),
            ("Meta+KeyH", "Hide"),
            ("Alt+Meta+KeyH", "Hide Others"),
            ("Meta+KeyM", "Minimize"),
            ("Meta+Comma", "Settings"),
            ("Meta+BracketLeft", "Back"),
            ("Meta+BracketRight", "Forward"),
            ("Meta+KeyR", "Reload Page"),
            ("Ctrl+Meta+KeyF", "Enter Full Screen"),
            ("Meta+KeyO", "Open in Space"),
            ("Meta+KeyC", "Copy"),
            ("Meta+KeyV", "Paste"),
            ("Meta+KeyX", "Cut"),
            ("Meta+KeyA", "Select All"),
            ("Meta+KeyZ", "Undo"),
            ("Shift+Meta+KeyZ", "Redo"),
            ("Meta+Backquote", "the next window"),
        ],
        Os::Windows => &[
            ("Ctrl+KeyN", "New Window"),
            ("Alt+F4", "Close Window"),
            ("Ctrl+KeyC", "Copy"),
            ("Ctrl+KeyV", "Paste"),
            ("Ctrl+KeyX", "Cut"),
            ("Ctrl+KeyA", "Select All"),
            ("Ctrl+KeyZ", "Undo"),
            ("Ctrl+KeyY", "Redo"),
        ],
    }
}

/// Safari's own sidebar key, Margin's sidebar key too there (ShellSafariSidebar.swift: Safari's sidebar kept closed
/// under Margin). The Mac's only.
pub const SAFARI_SIDEBAR_KEY: &str = "Shift+Meta+KeyL";

/// The hot keys: each combination and its command.
pub type Bindings = BTreeMap<Combo, AppCommand>;

/// The defaults' bindings (Swift `ShortcutSet.bindings`).
pub fn default_bindings(os: Os) -> Bindings {
    bindings_from(&HashMap::new(), os, false)
}

/// `keys` (`{ command: [combination] }`: a copy's in Windows' overlay shell, [`settings_keys`]' where Margin hosts) as
/// bindings (Swift `ShortcutSet.bindings(from:)`): a command it doesn't name keeps its default; one it names with
/// nothing usable has none; the palette always has the OS's palette default too (⌘T, Ctrl+T); a combination two
/// commands name goes to the first in [`AppCommand::ALL`]'s order (Settings refuse that anyway). `safari` (the
/// Mac's): ⇧⌘L is the sidebar's too, unless another command has it. On Windows, a Mac-written combination is its
/// command's Windows default.
pub fn bindings_from(keys: &HashMap<String, Vec<String>>, os: Os, safari: bool) -> Bindings {
    let mut out = Bindings::new();
    for command in AppCommand::ALL {
        // (A command not on this OS yet: none, whatever the copy sends.)
        let Some(default) = default_for(command, os) else { continue };
        let mut texts: Vec<&str> = match keys.get(command.name()) {
            Some(list) => list.iter().map(String::as_str).collect(),
            None => vec![default],
        };
        if os == Os::Windows {
            for t in texts.iter_mut() {
                if mac_written(command).contains(t) {
                    *t = default;
                }
            }
        }
        if command == AppCommand::Palette && !texts.contains(&default) {
            texts.push(default);
        }
        if command == AppCommand::ToggleSidebar && safari && !texts.contains(&SAFARI_SIDEBAR_KEY) {
            texts.push(SAFARI_SIDEBAR_KEY);
        }
        for text in texts {
            if let Some(combo) = Combo::parse(text) {
                out.entry(combo).or_insert(command);
            }
        }
    }
    out
}

/// Margin's Settings' navigation fields (`settings.shortcuts`: app/shared/ui/settings-form.ts `SHORTCUT_FIELDS`), each
/// with its command.
const NAVIGATION_FIELDS: [(&str, AppCommand); 4] = [
    ("nextTab", AppCommand::NextTab),
    ("prevTab", AppCommand::PrevTab),
    ("nextSpace", AppCommand::NextSpace),
    ("prevSpace", AppCommand::PrevSpace),
];

/// What one of Margin.app's own keys' settings stands for: one command, the nine of a numbered one (its digit, 1–9),
/// or the four of an arrow one (its arrow: ←, →, ↑, ↓).
#[derive(Clone, Copy, PartialEq, Eq)]
enum AppKeyField {
    One,
    Digits,
    Arrows,
}

/// Margin.app's own keys' fields (`settings.appKeys`: extension/shared/app-keys.ts `APP_KEYS`, `COMMANDS`): a field's
/// id, its command's name (a numbered one's prefix, its digit after; an arrow one's, its arrow's end after), its kind.
const APP_KEY_FIELDS: [(&str, &str, AppKeyField); 15] = [
    ("focusAddress", "focus-address", AppKeyField::One),
    ("copyUrl", "copy-url", AppKeyField::One),
    ("togglePin", "toggle-pin", AppKeyField::One),
    ("reopenArchived", "reopen-archived", AppKeyField::One),
    ("littleArc", "little-arc", AppKeyField::One),
    ("privateWindow", "new-private-window", AppKeyField::One),
    ("toggleToolbar", "toggle-toolbar", AppKeyField::One),
    ("addSplit", "add-split", AppKeyField::One),
    ("askIntelligence", "ask-intelligence", AppKeyField::One),
    ("editTheme", "edit-theme", AppKeyField::One),
    ("themeChanges", "theme-changes", AppKeyField::One),
    ("spaceDigits", "space-", AppKeyField::Digits),
    ("itemDigits", "item-", AppKeyField::Digits),
    ("paneFocus", "focus-pane-", AppKeyField::Arrows),
    ("paneMove", "move-pane-", AppKeyField::Arrows),
];

/// An arrow one's four, in app-keys.ts' order: the arrow's `code` and its command's end.
const ARROW_ENDS: [(&str, &str); 4] =
    [("ArrowLeft", "left"), ("ArrowRight", "right"), ("ArrowUp", "up"), ("ArrowDown", "down")];

/// `combo`'s modifiers with another key (`code`, one of [`KEYS`]').
fn with_code(combo: Combo, code: &str) -> Option<Combo> {
    KEYS.iter().find(|k| k.0 == code).map(|k| Combo { code: k.0, modifiers: combo.modifiers })
}

/// Margin's own settings as the `keys` shape ([`bindings_from`]'s `{ command: [combination] }`): the ones its
/// Settings page shows and edits (app/shared/ui/settings-form.ts), read as it reads them. A field with a combination
/// saved names its command(s) with it; `''` names them with none (turned off); anything else (none saved,
/// not a combination, one with no ⌘, ⌥ or ⌃ (⇧ and a letter is typing), a numbered key's without a digit, an arrow one's
/// without an arrow, another shape) names nothing, so its default holds, as Settings shows it. The palette (the new tab) and the new window have no setting.
pub fn settings_keys(settings: &serde_json::Map<String, serde_json::Value>) -> HashMap<String, Vec<String>> {
    use serde_json::Value;
    let combo = |v: Option<&Value>| v.and_then(Value::as_str).and_then(Combo::parse);
    let mut out: HashMap<String, Vec<String>> = HashMap::new();
    let navigation = settings.get("shortcuts").and_then(Value::as_object);
    let mut own = |command: AppCommand, saved: Option<&Value>| {
        if saved.and_then(Value::as_str) == Some("") {
            out.insert(command.name().into(), Vec::new()); // (turned off)
        } else if let Some(c) = combo(saved) {
            out.insert(command.name().into(), vec![c.text()]);
        }
    };
    for (field, command) in NAVIGATION_FIELDS {
        own(command, navigation.and_then(|n| n.get(field)));
    }
    own(AppCommand::ToggleSidebar, settings.get("sidebarShortcut"));
    let own = settings.get("appKeys").and_then(Value::as_object);
    for (field, command, kind) in APP_KEY_FIELDS {
        let Some(saved) = own.and_then(|o| o.get(field)) else { continue };
        // (None: turned off.)
        let given = if saved.as_str() == Some("") {
            None
        } else {
            let Some(c) = combo(Some(saved)) else { continue };
            let fits = match kind {
                AppKeyField::One => true,
                AppKeyField::Digits => c.code.starts_with("Digit"),
                AppKeyField::Arrows => ARROW_ENDS.iter().any(|(code, _)| *code == c.code),
            };
            if !fits {
                continue;
            }
            Some(c)
        };
        let mut name = |name: String, c: Option<Combo>| {
            out.insert(name, c.map(|c| vec![c.text()]).unwrap_or_default());
        };
        match kind {
            AppKeyField::One => name(command.into(), given),
            AppKeyField::Digits => {
                for n in 1..=9 {
                    name(format!("{command}{n}"), given.and_then(|c| with_code(c, &format!("Digit{n}"))));
                }
            }
            AppKeyField::Arrows => {
                for (code, end) in ARROW_ENDS {
                    name(format!("{command}{end}"), given.and_then(|c| with_code(c, code)));
                }
            }
        }
    }
    out
}

/// The keys Margin holds, from Margin's own settings (the ones its window draws and its Settings page edits: on the
/// Mac `DataSetWindowSource.drawnSettings`, on Windows hosted/source.rs `Source::settings`), over the OS's defaults:
/// [`settings_keys`] read by [`bindings_from`] (a command not named keeps its default; one turned off has none; the
/// palette always has its default; on Windows a Mac-written combination is its command's default, and a command not
/// on Windows yet has none). Its one rule: the shell registers what this says, at start and each time those settings
/// change (2026-12-01: before, the Mac held the linked copy's own `keys`, so a key changed in Margin's Settings was
/// kept and shown but never held).
pub fn settings_bindings(settings: &serde_json::Map<String, serde_json::Value>, os: Os) -> Bindings {
    bindings_from(&settings_keys(settings), os, false)
}

/// The front window's bindings (Shell.updateKeys): its copy's, and while its page is in full screen (a video)
/// only the tab and space keys: the palette and the rest are the page's then.
pub fn bindings_for_front(
    keys: &HashMap<String, Vec<String>>,
    os: Os,
    safari: bool,
    page_fullscreen: bool,
) -> Bindings {
    let mut b = bindings_from(keys, os, safari);
    if page_fullscreen {
        b.retain(|_, c| c.repeats());
    }
    b
}

/// The keys Margin holds now, of `bindings` (Margin hosting apps in its own window): a hosted app in front
/// (`margin_in_front` false) keeps its own ⌘L, ⌘D, ⌘1–9… unless it's a browser
/// ([`AppCommand::browser_only`]); the sidebar's key is Margin's over it too (in full screen with the sidebar hidden
/// it's the only key to it); a numbered key with nothing behind it (more than the window's `spaces`, or its
/// sidebar's rows, `items`: its page says them) isn't held at all, so the press reaches the app in front (a hot key
/// can't pass one on). Counts not said yet: every number held.
pub fn held(
    bindings: &Bindings,
    margin_in_front: bool,
    browser: bool,
    spaces: Option<u32>,
    items: Option<u32>,
) -> Bindings {
    bindings
        .iter()
        .filter(|(_, command)| {
            if !margin_in_front && command.browser_only() && !browser {
                return false;
            }
            if let (Some(n), Some(spaces)) = (command.space_number(), spaces) {
                if n > spaces {
                    return false;
                }
            }
            if let (Some(n), Some(items)) = (command.item_number(), items) {
                if n > items {
                    return false;
                }
            }
            true
        })
        .map(|(c, a)| (*c, *a))
        .collect()
}

/// The keys Margin holds while a private window of a browser's has them (session/private.rs), of the ones [`held`] says:
/// that browser's own are its own there, as in any window of its (a new tab, its address field, a bookmark, its tabs by
/// number, the tab closed last). Margin's row for it isn't a page's, so there's nothing of its Margin could copy, pin or ask
/// about. A key the person gave the command bar themselves stays Margin's: only ⌘T goes.
pub fn held_in_private(held: &Bindings) -> Bindings {
    let new_tab = default_for(AppCommand::Palette, Os::MacOs).and_then(Combo::parse);
    held.iter()
        .filter(|(combo, command)| match command {
            AppCommand::Palette => Some(**combo) != new_tab,
            AppCommand::AskIntelligence => false,
            c => !c.browser_only(),
        })
        .map(|(c, a)| (*c, *a))
        .collect()
}

/// What's in front, for the hosted gates ([`hosted_active`], [`guards_quit`], [`guards_app_keys`]).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Front {
    /// The front app's pid (`None`: unread).
    pub pid: Option<u32>,
    /// Margin's own pid.
    pub own: u32,
    /// The front app is one Margin hosts.
    pub hosted: bool,
    /// A Margin window is open.
    pub window_open: bool,
    /// A Margin window is on the current Space (desktop).
    pub on_current_space: bool,
}

/// Margin hosting apps in its own window: its keys are the app's while Margin itself is the active app (one of its
/// windows open), or while an app it hosts is with a Margin window on the current Space; let go otherwise, so other
/// apps keep their keys. A hot key reaches Margin only: the hosted app never gets the same press too.
pub fn hosted_active(f: Front) -> bool {
    let Some(pid) = f.pid else { return false };
    if !f.window_open {
        return false;
    }
    pid == f.own || (f.hosted && f.on_current_space)
}

/// Whether ⌘Q and ⌥⌘Q are Margin's first (the quit guard): it isn't quitting already, Margin or an app it hosts is in
/// front ([`hosted_active`]), and either Margin asks before it quits (`asks`: its stored setting, off after "Always
/// quit") or it's a hosted app in front. With asking off the key in a hosted app is still Margin's: it quits Margin
/// without asking, never the hosted app alone, which would leave its item dead in Margin; with Margin itself in front
/// it's then Margin's own Quit. Never held for an app Margin doesn't host: ⌘Q there is that app's.
pub fn guards_quit(f: Front, asks: bool, quitting: bool) -> bool {
    !quitting && (asks || f.pid != Some(f.own)) && hosted_active(f)
}

/// Whether a hosted app's own keys ([`AppKey`]) are Margin's: an app Margin hosts is in front (not Margin itself,
/// whose menu has them), with a Margin window on the current Space, and Margin isn't quitting.
pub fn guards_app_keys(f: Front, quitting: bool) -> bool {
    !quitting && f.pid != Some(f.own) && hosted_active(f)
}

/// Open in ⟨space⟩'s key in a quick window (Little Arc's ⌘O; session/quick.rs): held only while a quick window of
/// Margin's is the front app's window ([`guards_quick_keys`]), so Safari's own ⌘O (Open File…) is its own everywhere else.
pub const QUICK_KEY: &str = "Meta+KeyO";

/// Whether Open in ⟨space⟩'s key ([`QUICK_KEY`]) is Margin's: a quick window of Margin's has the keys (`front_quick`:
/// the platform's word, its browser the active app and that window its focused one) and Margin isn't quitting.
pub fn guards_quick_keys(front_quick: bool, quitting: bool) -> bool {
    front_quick && !quitting
}

/// A Chrome or Edge app, any channel (bundle ids `com.google.Chrome…`, `com.microsoft.edgemac…`).
pub fn is_chromium_bundle(bundle: &str) -> bool {
    browsers::is_mac_app_of(browsers::Engine::Chromium, bundle)
}

/// A hosted app that is a browser (the browser-only keys are Margin's there): one of the browsers Margin links with
/// (`linked`: their bundle ids), or Chrome or Edge in any channel. (A Safari window a copy made is one too: the shell
/// says so before asking.)
pub fn is_browser_app(bundle: &str, linked: &HashSet<String>) -> bool {
    linked.contains(bundle) || is_chromium_bundle(bundle)
}

/// A hosted app's own key Margin takes while that app is in front ([`guards_app_keys`]), and what it is: in the
/// window Margin hosts each would take the window out of Margin (or close every tab of a Safari window), so Margin
/// does what its own menu would (⌘W its Close Tab) or nothing; in another window of the app's (a meeting, a draft),
/// ⌘W closes it and ⌘M minimizes it, as there. The shell does each.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AppKey {
    CloseTab,
    /// Safari: Close Window, every tab in it.
    CloseWindow,
    /// Safari: Close Other Tabs; most apps: Close All.
    CloseOthers,
    Minimize,
    Hide,
    /// Margin itself among the others.
    HideOthers,
    /// Out of Margin's Space, into one of its own.
    FullScreen,
}

impl AppKey {
    pub const ALL: [AppKey; 7] = [
        AppKey::CloseTab,
        AppKey::CloseWindow,
        AppKey::CloseOthers,
        AppKey::Minimize,
        AppKey::Hide,
        AppKey::HideOthers,
        AppKey::FullScreen,
    ];
    /// Its combination as Settings write one.
    pub fn text(self) -> &'static str {
        match self {
            AppKey::CloseTab => "Meta+KeyW",
            AppKey::CloseWindow => "Shift+Meta+KeyW",
            AppKey::CloseOthers => "Alt+Meta+KeyW",
            AppKey::Minimize => "Meta+KeyM",
            AppKey::Hide => "Meta+KeyH",
            AppKey::HideOthers => "Alt+Meta+KeyH",
            AppKey::FullScreen => "Ctrl+Meta+KeyF",
        }
    }
    /// For the log: "⌘W".
    pub fn name(self) -> &'static str {
        match self {
            AppKey::CloseTab => "⌘W",
            AppKey::CloseWindow => "⇧⌘W",
            AppKey::CloseOthers => "⌥⌘W",
            AppKey::Minimize => "⌘M",
            AppKey::Hide => "⌘H",
            AppKey::HideOthers => "⌥⌘H",
            AppKey::FullScreen => "⌃⌘F",
        }
    }
    /// The browser's own in a private window of its: the tab, or the window with all of them, closes there as anywhere.
    pub fn private_keeps(self) -> bool {
        matches!(self, AppKey::CloseTab | AppKey::CloseWindow | AppKey::CloseOthers)
    }
    pub fn combo(self) -> Combo {
        Combo::parse(self.text()).unwrap_or(Combo { code: "KeyW", modifiers: Modifiers::META })
    }
}

/// The quit guard's two combinations, and whether each keeps the windows (⌥⌘Q, a browser's Quit and Keep Windows).
pub const QUIT_KEYS: [(&str, bool); 2] = [("Meta+KeyQ", false), ("Alt+Meta+KeyQ", true)];

/// Windows' quit guard: Alt+F4 (a window's own Close there) asks Margin's quit first while Margin or an app it hosts
/// is in front, as ⌘Q does on the Mac (Tirth, 2026-11-30): never the hosted app's window alone, never Margin's tab.
pub const WINDOWS_QUIT_KEYS: [(&str, bool); 1] = [("Alt+F4", false)];

/// A hosted app's own key as Margin holds it on an OS (None: not held there). The Mac: each of [`AppKey`]'s. Windows
/// (Tirth, 2026-12-01): only what would take the window out of Margin, Ctrl+F4 (a window's or document's own close),
/// as Margin's Close Tab; Ctrl+W stays the app's own close of a tab or document, which never takes its window out of
/// Margin, unlike ⌘W on the Mac; Alt+F4 is the quit guard's. No Safari window there.
pub fn app_key_combo(key: AppKey, os: Os) -> Option<Combo> {
    match os {
        Os::Windows => (key == AppKey::CloseTab).then(|| Combo::parse("Ctrl+F4")).flatten(),
        _ => Some(key.combo()),
    }
}

/// The quit guard's combinations on an OS, and whether each keeps the windows.
pub fn quit_keys(os: Os) -> &'static [(&'static str, bool)] {
    match os {
        Os::Windows => &WINDOWS_QUIT_KEYS,
        _ => &QUIT_KEYS,
    }
}

/// Whether Margin's keys are the app's now (Swift `ShortcutSet.active`): a linked browser is the active app and
/// its front window has Margin's overlay showing.
pub fn active(front_pid: Option<u32>, linked_pids: &HashSet<u32>, front_window_has_overlay: bool) -> bool {
    front_pid.is_some_and(|p| linked_pids.contains(&p)) && front_window_has_overlay
}

/// Whether the keys are held (Shell.updateKeys): [`active`], or mid-switch with a linked browser or Margin itself
/// in front (no overlay may be shown over the front window then, and the keys go to the switch). `mid_switch` is
/// the Swift `keysMidSwitch`, which only the Mac's handoff sets: the close-based switch (`switch.rs`) leaves it
/// false, so on Windows this is [`active`].
pub fn keys_held(
    front_pid: Option<u32>,
    linked_pids: &HashSet<u32>,
    front_window_has_overlay: bool,
    mid_switch: bool,
    own_pid: u32,
) -> bool {
    active(front_pid, linked_pids, front_window_has_overlay)
        || (mid_switch && front_pid.is_some_and(|p| linked_pids.contains(&p) || p == own_pid))
}

/// The overlay that last had the keys, and when (Shell.keysOverlay): a moment with none matched over the front
/// window (a window being made or moved, a desktop settling) keeps them for [`KeysFront::GRACE`] while its browser
/// stays in front, so a press then is still Margin's, not the page's (seen 2026-11-08). `K`: the shell's key for
/// an overlay (its link and window id).
#[derive(Clone, Debug, Default)]
pub struct KeysFront<K> {
    last: Option<(K, u32, Secs)>,
}

impl<K: Clone> KeysFront<K> {
    pub const GRACE: Secs = 1.0;

    pub fn new() -> Self {
        Self { last: None }
    }

    /// The overlay with the keys: `matched` (the front window's overlay, and its browser's pid), else the last one
    /// within the grace if its browser is still the front app and it's still shown.
    pub fn front(
        &mut self,
        matched: Option<(K, u32)>,
        front_pid: Option<u32>,
        now: Secs,
        shown: impl Fn(&K) -> bool,
    ) -> Option<K> {
        if let Some((key, pid)) = matched {
            self.last = Some((key.clone(), pid, now));
            return Some(key);
        }
        let (key, pid, at) = self.last.as_ref()?;
        (front_pid == Some(*pid) && now - at < Self::GRACE && shown(key)).then(|| key.clone())
    }
}

/// Where a key goes (Shell.run), for the front overlay.
#[derive(Clone, Debug, PartialEq)]
pub enum KeyRoute {
    /// Pushed to the front overlay as `{"type":"command","name":…}` (with `repeat` for a tab key): the palette
    /// and the sidebar, with no round trip through the browser; the tab keys, whose row the page works out and
    /// highlights at once (ui/behaviors/tab-keys.ts; 2026-11-07). [`command_push`] writes it.
    Overlay { name: &'static str, repeat: Option<bool> },
    /// ⌘N: a new Margin window from the front overlay's window (`across.rs` `new_margin_window`).
    NewWindow,
    /// A space key: across profiles first (`across.rs` `space_key`); not handled there, the copy's `navigate`
    /// with `action`.
    Space { dir: i32, action: &'static str },
    /// The copy's `navigate { action, windowId }` for the front overlay's window.
    Navigate { action: &'static str },
}

/// Where `command` goes. `overlay_ready`: the front overlay's page is ready (else a tab key goes to the copy).
pub fn route(command: AppCommand, is_repeat: bool, overlay_ready: bool) -> KeyRoute {
    match command {
        AppCommand::Palette | AppCommand::ToggleSidebar => KeyRoute::Overlay { name: command.name(), repeat: None },
        AppCommand::NewWindow => KeyRoute::NewWindow,
        AppCommand::NextSpace => KeyRoute::Space { dir: 1, action: command.name() },
        AppCommand::PrevSpace => KeyRoute::Space { dir: -1, action: command.name() },
        AppCommand::NextTab | AppCommand::PrevTab if overlay_ready => {
            KeyRoute::Overlay { name: command.name(), repeat: Some(is_repeat) }
        }
        AppCommand::NextTab | AppCommand::PrevTab => KeyRoute::Navigate { action: command.name() },
        // (The Mac app's later commands: never bound on Windows yet, the overlay's if ever.)
        _ => KeyRoute::Overlay { name: command.name(), repeat: None },
    }
}

/// The overlay's `command` message.
pub fn command_push(name: &str, repeat: Option<bool>) -> serde_json::Value {
    match repeat {
        Some(r) => serde_json::json!({ "type": "command", "name": name, "repeat": r }),
        None => serde_json::json!({ "type": "command", "name": name }),
    }
}

/// Registering and letting go of a hot key: the OS's (Carbon on the Mac, `RegisterHotKey` on Windows), or a test's
/// stand-in. The shell hands each hit to [`AppShortcuts::hit`] with its id.
pub trait HotKeyRegistrar {
    /// False if it can't be had (another app has it).
    fn register(&mut self, combo: &Combo, id: u32) -> bool;
    fn unregister(&mut self, id: u32);
}

/// A held key's repeat: the OS's own delay and rate (Mac: `NSEvent.keyRepeatDelay`, `keyRepeatInterval`; Windows:
/// [`KeyRepeat::windows`]).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct KeyRepeat {
    pub delay: Secs,
    pub interval: Secs,
}

impl Default for KeyRepeat {
    fn default() -> Self {
        Self { delay: 0.5, interval: 1.0 / 30.0 }
    }
}

impl KeyRepeat {
    /// From Windows' keyboard settings (`SystemParametersInfoW`): `SPI_GETKEYBOARDDELAY` 0–3 is about 250 ms to
    /// 1 s, `SPI_GETKEYBOARDSPEED` 0–31 about 2.5 to 30 repeats a second (Microsoft's documented ends; linear
    /// between them, as near as the docs say). Out-of-range values are clamped.
    pub fn windows(delay_setting: u32, speed_setting: u32) -> Self {
        let delay = 0.25 * (f64::from(delay_setting.min(3)) + 1.0);
        let rate = 2.5 + f64::from(speed_setting.min(31)) * (27.5 / 31.0);
        Self { delay, interval: 1.0 / rate }
    }
}

/// A command to run: whether it's a held key's repeat (not a press).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Run {
    pub command: AppCommand,
    pub is_repeat: bool,
}

/// A hot key pressed ([`AppShortcuts::press`]): one of Margin's keys, the quit guard's (⌥⌘Q: `keep_windows`), or a
/// hosted app's own key Margin took.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Hit {
    Command(Run),
    Quit {
        keep_windows: bool,
    },
    AppKey(AppKey),
    /// Open in ⟨space⟩ in the quick window in front ([`QUICK_KEY`]).
    QuickOpen,
}

#[derive(Clone, Copy, Debug)]
struct Repeating {
    id: u32,
    combo: Combo,
    command: AppCommand,
    next_at: Secs,
}

/// Margin's keys, held while they should be ([`keys_held`]) and let go otherwise (Swift `AppShortcuts`), sans IO:
/// the registrar is passed in, time is passed in, and the commands to run are returned.
///
/// Two ways to repeat a held key: the timer here (the Mac's: a hot key fires once a press; the shell calls
/// [`AppShortcuts::tick`] at [`AppShortcuts::next_tick`] and [`AppShortcuts::release`] as the key goes up), or the
/// OS's own repeats (Windows: `RegisterHotKey` without `MOD_NOREPEAT` sends `WM_HOTKEY` again at the keyboard rate,
/// and no release: the shell passes those to [`AppShortcuts::os_repeat`] and never calls `tick`).
#[derive(Debug)]
pub struct AppShortcuts {
    bindings: Vec<(Combo, AppCommand)>,
    /// Each binding's hot key id (`ids[i]` is `bindings[i]`'s). A rebind keeps it for the same combination and
    /// command, so a key held through a rebind is never let go and its repeat runs on (the keys held change with the
    /// app in front: 2026-11-25, a held ⌥⌘↓ stopped as the run went from a Safari tab to an app).
    ids: Vec<u32>,
    active: bool,
    /// The quit guard and the hosted app's keys, held apart from Margin's keys by their own rules.
    guards_quit: bool,
    guards_app_keys: bool,
    /// A private window has the keys: the ones it keeps ([`AppKey::private_keeps`]) aren't held.
    in_private: bool,
    /// Open in ⟨space⟩'s key while a quick window has the keys ([`guards_quick_keys`]).
    guards_quick_keys: bool,
    /// The ones another app holds (tried again each time they're taken).
    unavailable: Vec<Combo>,
    key_repeat: KeyRepeat,
    repeating: Option<Repeating>,
    /// The quit guard's combinations (`quit_keys`) and the OS whose hosted app's keys are held (`app_key_combo`): the
    /// Mac's unless told another OS's.
    quit: &'static [(&'static str, bool)],
    os: Os,
    /// The guards' keys by letter ([`AppShortcuts::set_letters`]).
    letters: Letters,
}

/// Where a keyboard layout has the letters macOS's own keys go by: a letter's key as [`KEYS`] names it (`KeyW`: its
/// place on a US keyboard), and the key that types it with ⌘ held. One not named: that same place.
pub type Letters = BTreeMap<&'static str, &'static str>;

/// The letters the guards hold ([`AppKey`], [`QUIT_KEYS`], [`QUICK_KEY`]).
pub const GUARD_LETTERS: [&str; 6] = ["KeyW", "KeyM", "KeyH", "KeyQ", "KeyF", "KeyO"];

/// The letters from a layout's Mac key codes (`{ "KeyW": 6, … }`); a key that isn't one of [`KEYS`]: left out.
pub fn letters_from_mac(codes: &HashMap<String, u16>) -> Letters {
    GUARD_LETTERS
        .iter()
        .filter_map(|l| {
            let code = codes.get(*l)?;
            KEYS.iter().find(|k| k.2 == *code).map(|k| (*l, k.0))
        })
        .collect()
}

impl AppShortcuts {
    /// The shortest wait before the first repeat, and between repeats, whatever the OS says.
    pub const MIN_DELAY: Secs = 0.05;
    pub const MIN_INTERVAL: Secs = 0.02;
    /// The ids of the quit guard's two keys, and of the hosted app's keys ([`AppKey::ALL`]'s order).
    pub const QUIT_ID_BASE: u32 = 900;
    pub const APP_KEY_ID_BASE: u32 = 920;
    /// The id of Open in ⟨space⟩'s key in a quick window ([`QUICK_KEY`]).
    pub const QUICK_KEY_ID: u32 = 940;

    pub fn new(bindings: Bindings, key_repeat: KeyRepeat) -> Self {
        let bindings = Self::ordered(bindings);
        Self {
            ids: (0..bindings.len()).map(|i| u32::try_from(i).unwrap_or(u32::MAX)).collect(),
            bindings,
            active: false,
            guards_quit: false,
            guards_app_keys: false,
            in_private: false,
            guards_quick_keys: false,
            unavailable: Vec::new(),
            key_repeat,
            repeating: None,
            quit: &QUIT_KEYS,
            os: Os::MacOs,
            letters: Letters::new(),
        }
    }

    /// The quit guard's combinations of that OS (`quit_keys`), and its hosted app's keys (`app_key_combo`), instead of
    /// the Mac's.
    pub fn with_quit_keys(mut self, os: Os) -> Self {
        self.quit = quit_keys(os);
        self.os = os;
        self
    }

    /// The keyboard's layout, at start and as it changes. The guards hold macOS's own keys, and those go by the letter
    /// typed: on a French keyboard ⌘W is the key a US one has for Z, and the guard held that one's place, so ⌘Z closed a
    /// tab and the real ⌘W the hosted window. (Margin's own keys go by their place, as they are recorded.) The ones held
    /// now are let go and taken again. Returns the combinations another app holds.
    pub fn set_letters(&mut self, registrar: &mut dyn HotKeyRegistrar, letters: Letters) -> Vec<Combo> {
        if letters == self.letters {
            return Vec::new();
        }
        Self::guard(registrar, false, &self.guards_held());
        self.letters = letters;
        Self::guard(registrar, true, &self.guards_held())
    }

    fn guards_held(&self) -> Vec<(u32, Combo)> {
        [
            (self.guards_quit, self.quit_ids()),
            (self.guards_app_keys, self.app_keys()),
            (self.guards_quick_keys, self.quick_ids()),
        ]
        .into_iter()
        .filter(|g| g.0)
        .flat_map(|g| g.1)
        .collect()
    }

    /// A guard's combination where the layout has its letter.
    fn placed(&self, combo: Combo) -> Combo {
        self.letters.get(combo.code).map_or(combo, |&code| Combo { code, modifiers: combo.modifiers })
    }

    pub fn bindings(&self) -> &[(Combo, AppCommand)] {
        &self.bindings
    }
    pub fn is_active(&self) -> bool {
        self.active
    }
    pub fn guards_quit(&self) -> bool {
        self.guards_quit
    }
    pub fn guards_app_keys(&self) -> bool {
        self.guards_app_keys
    }
    pub fn guards_quick_keys(&self) -> bool {
        self.guards_quick_keys
    }

    /// Open in ⟨space⟩'s key in a quick window held or let go ([`guards_quick_keys`] says when). Returns the
    /// combinations another app holds.
    pub fn set_quick_key_guard(&mut self, registrar: &mut dyn HotKeyRegistrar, active: bool) -> Vec<Combo> {
        if active == self.guards_quick_keys {
            return Vec::new();
        }
        self.guards_quick_keys = active;
        Self::guard(registrar, active, &self.quick_ids())
    }

    /// The quit guard held or let go (⌘Q, ⌥⌘Q: [`guards_quit`] says when). Returns the combinations another app
    /// holds ("⌘Q is another app's: Margin can't ask before it quits by it").
    pub fn set_quit_guard(&mut self, registrar: &mut dyn HotKeyRegistrar, active: bool) -> Vec<Combo> {
        if active == self.guards_quit {
            return Vec::new();
        }
        self.guards_quit = active;
        let keys = self.quit_ids();
        Self::guard(registrar, active, &keys)
    }

    /// The hosted app's own keys held or let go ([`guards_app_keys`] says when). Returns the combinations another
    /// app holds ("⌘W is another app's: a hosted app keeps it").
    pub fn set_app_key_guard(&mut self, registrar: &mut dyn HotKeyRegistrar, active: bool) -> Vec<Combo> {
        self.set_app_key_guard_in(registrar, active, false)
    }

    /// The same by which window has them: with a private one's (`private`) the ones it keeps let go, and taken again with
    /// a page's of the same browser. Only what changes is taken or let go.
    pub fn set_app_key_guard_in(
        &mut self,
        registrar: &mut dyn HotKeyRegistrar,
        active: bool,
        private: bool,
    ) -> Vec<Combo> {
        if (active, private) == (self.guards_app_keys, self.in_private) {
            return Vec::new();
        }
        let of = |s: &Self| if s.guards_app_keys { s.app_keys() } else { Vec::new() };
        let was = of(self);
        (self.guards_app_keys, self.in_private) = (active, private);
        let now = of(self);
        let without = |a: &[(u32, Combo)], b: &[(u32, Combo)]| -> Vec<(u32, Combo)> {
            a.iter().filter(|k| !b.contains(k)).copied().collect()
        };
        Self::guard(registrar, false, &without(&was, &now));
        Self::guard(registrar, true, &without(&now, &was))
    }

    /// The hosted app's keys held on its OS with their ids ([`AppKey::ALL`]'s order from `APP_KEY_ID_BASE`, whatever the
    /// OS holds).
    fn app_keys(&self) -> Vec<(u32, Combo)> {
        AppKey::ALL
            .iter()
            .enumerate()
            .filter(|(_, k)| !(self.in_private && k.private_keeps()))
            .filter_map(|(i, k)| {
                app_key_combo(*k, self.os)
                    .map(|c| (Self::APP_KEY_ID_BASE + u32::try_from(i).unwrap_or(0), self.placed(c)))
            })
            .collect()
    }

    fn quit_ids(&self) -> Vec<(u32, Combo)> {
        self.quit
            .iter()
            .enumerate()
            .filter_map(|(i, (t, _))| {
                Combo::parse(t).map(|c| (Self::QUIT_ID_BASE + u32::try_from(i).unwrap_or(0), self.placed(c)))
            })
            .collect()
    }

    fn quick_ids(&self) -> Vec<(u32, Combo)> {
        Combo::parse(QUICK_KEY).map(|c| (Self::QUICK_KEY_ID, self.placed(c))).into_iter().collect()
    }

    fn guard(registrar: &mut dyn HotKeyRegistrar, active: bool, keys: &[(u32, Combo)]) -> Vec<Combo> {
        let mut taken = Vec::new();
        for &(id, ref combo) in keys {
            if !active {
                registrar.unregister(id);
            } else if !registrar.register(combo, id) {
                taken.push(*combo);
            }
        }
        taken
    }

    /// A hot key pressed, whatever its id: a hosted app's key while that guard holds, the quit guard's while it
    /// holds, else one of Margin's keys ([`AppShortcuts::hit`]).
    pub fn press(&mut self, id: u32, now: Secs) -> Option<Hit> {
        if id == Self::QUICK_KEY_ID {
            return self.guards_quick_keys.then_some(Hit::QuickOpen);
        }
        if id >= Self::APP_KEY_ID_BASE {
            let key = AppKey::ALL.get(usize::try_from(id - Self::APP_KEY_ID_BASE).ok()?)?;
            let ours = self.guards_app_keys && !(self.in_private && key.private_keeps());
            return ours.then_some(Hit::AppKey(*key));
        }
        if id >= Self::QUIT_ID_BASE {
            let (_, keep_windows) = self.quit.get(usize::try_from(id - Self::QUIT_ID_BASE).ok()?)?;
            return self.guards_quit.then_some(Hit::Quit { keep_windows: *keep_windows });
        }
        self.hit(id, now).map(Hit::Command)
    }
    pub fn unavailable(&self) -> &[Combo] {
        &self.unavailable
    }
    pub fn set_key_repeat(&mut self, key_repeat: KeyRepeat) {
        self.key_repeat = key_repeat;
    }

    /// Ordered by command, then combination, so an id is the same for the same bindings.
    fn ordered(bindings: Bindings) -> Vec<(Combo, AppCommand)> {
        let mut v: Vec<(Combo, AppCommand)> = bindings.into_iter().collect();
        v.sort_by(|a, b| (a.1.name(), a.0).cmp(&(b.1.name(), b.0)));
        v
    }

    /// New combinations (Margin's settings changed, a copy's `keys` in Windows' overlay shell, or the ones held for the
    /// app in front): while the keys are held, only those dropped are let go and only those added taken (a kept one
    /// another app held is tried again); each kept one keeps its id, so a key held through it stays held and its
    /// repeat goes on. Returns the ones another app holds, as [`AppShortcuts::set_active`] (none when nothing changed).
    pub fn rebind(&mut self, registrar: &mut dyn HotKeyRegistrar, next: Bindings) -> Vec<(Combo, AppCommand)> {
        let ordered = Self::ordered(next);
        if ordered == self.bindings {
            return Vec::new();
        }
        // (A kept binding keeps its id; an added one has the lowest id no binding has.)
        let kept: Vec<Option<u32>> =
            ordered.iter().map(|b| self.bindings.iter().position(|o| o == b).map(|i| self.ids[i])).collect();
        let mut used: HashSet<u32> = kept.iter().flatten().copied().collect();
        let mut free = 0u32;
        let ids: Vec<u32> = kept
            .iter()
            .map(|id| {
                id.unwrap_or_else(|| {
                    while used.contains(&free) {
                        free += 1;
                    }
                    used.insert(free);
                    free
                })
            })
            .collect();
        let mut taken = Vec::new();
        if self.active {
            for (i, id) in self.ids.iter().enumerate() {
                if !ordered.contains(&self.bindings[i]) {
                    registrar.unregister(*id);
                }
            }
            let mut unavailable = Vec::new();
            for (i, (combo, command)) in ordered.iter().enumerate() {
                if kept[i].is_some() && !self.unavailable.contains(combo) {
                    continue;
                }
                if !registrar.register(combo, ids[i]) {
                    unavailable.push(*combo);
                    taken.push((*combo, *command));
                }
            }
            self.unavailable = unavailable;
        }
        if let Some(r) = self.repeating
            && !ordered.contains(&(r.combo, r.command))
        {
            self.repeating = None;
        }
        self.bindings = ordered;
        self.ids = ids;
        taken
    }

    /// Held or let go. Returns the combinations another app holds that were just found so (for the log:
    /// "⌃⌘T (palette) is another app's: not Margin's").
    pub fn set_active(&mut self, registrar: &mut dyn HotKeyRegistrar, active: bool) -> Vec<(Combo, AppCommand)> {
        if active == self.active {
            return Vec::new();
        }
        self.active = active;
        let mut taken = Vec::new();
        if active {
            self.unavailable.clear();
            for (&id, (combo, command)) in self.ids.iter().zip(&self.bindings) {
                if !registrar.register(combo, id) {
                    self.unavailable.push(*combo);
                    taken.push((*combo, *command));
                }
            }
        } else {
            self.repeating = None;
            for &id in &self.ids {
                registrar.unregister(id);
            }
        }
        taken
    }

    fn binding(&self, id: u32) -> Option<(Combo, AppCommand)> {
        if !self.active {
            return None;
        }
        self.ids.iter().position(|&i| i == id).map(|i| self.bindings[i])
    }

    /// A hot key pressed: its command, if the keys are held and it's one of them; a repeating one starts its
    /// repeat (the first after the delay).
    pub fn hit(&mut self, id: u32, now: Secs) -> Option<Run> {
        let (combo, command) = self.binding(id)?;
        self.repeating = None;
        if command.repeats() {
            let next_at = now + self.key_repeat.delay.max(Self::MIN_DELAY);
            self.repeating = Some(Repeating { id, combo, command, next_at });
        }
        Some(Run { command, is_repeat: false })
    }

    /// The OS's own repeat of a held hot key (Windows' `WM_HOTKEY` while the key is down): a repeat of a command
    /// that repeats, else nothing (the palette doesn't).
    pub fn os_repeat(&mut self, id: u32) -> Option<Run> {
        let (_, command) = self.binding(id)?;
        command.repeats().then_some(Run { command, is_repeat: true })
    }

    /// The hot key let go: its repeat stops.
    pub fn release(&mut self, id: u32) {
        if self.repeating.is_some_and(|r| r.id == id) {
            self.repeating = None;
        }
    }

    /// When [`AppShortcuts::tick`] is next due, while a key repeats.
    pub fn next_tick(&self) -> Option<Secs> {
        self.repeating.map(|r| r.next_at)
    }

    /// The repeat's clock: a repeat if one is due, the keys are held and the combination's modifiers are still down
    /// (the release can be missed, e.g. when another app comes forward: the repeat then stops at the next tick).
    pub fn tick(&mut self, now: Secs, modifiers_down: impl Fn(Modifiers) -> bool) -> Option<Run> {
        let r = self.repeating?;
        if now < r.next_at {
            return None;
        }
        if !self.active || !modifiers_down(r.combo.modifiers) {
            self.repeating = None;
            return None;
        }
        let next_at = now + self.key_repeat.interval.max(Self::MIN_INTERVAL);
        self.repeating = Some(Repeating { next_at, ..r });
        Some(Run { command: r.command, is_repeat: true })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn c(text: &str) -> Combo {
        Combo::parse(text).unwrap_or_else(|| panic!("{text} is a combination"))
    }
    fn keys(pairs: &[(&str, &[&str])]) -> HashMap<String, Vec<String>> {
        pairs.iter().map(|(k, v)| (k.to_string(), v.iter().map(|s| s.to_string()).collect())).collect()
    }

    #[derive(Default)]
    struct FakeRegistrar {
        held: BTreeMap<u32, Combo>,
        taken: Vec<Combo>,
        registrations: usize,
    }
    impl HotKeyRegistrar for FakeRegistrar {
        fn register(&mut self, combo: &Combo, id: u32) -> bool {
            self.registrations += 1;
            if self.taken.contains(combo) {
                return false;
            }
            self.held.insert(id, *combo);
            true
        }
        fn unregister(&mut self, id: u32) {
            self.held.remove(&id);
        }
    }
    impl FakeRegistrar {
        fn id(&self, text: &str) -> u32 {
            let combo = c(text);
            self.held.iter().find(|(_, v)| **v == combo).map(|(k, _)| *k).unwrap_or(u32::MAX)
        }
    }

    // app/platforms/macos/shell/tests/tests.swift shortcuts()
    #[test]
    fn parsing() {
        let down = c("Ctrl+Meta+ArrowDown");
        assert_eq!((down.code(), down.modifiers()), ("ArrowDown", Modifiers::CTRL.union(Modifiers::META)));
        assert_eq!(c("Meta+KeyT").code(), "KeyT");
        assert!(Combo::parse("KeyT").is_none() && Combo::parse("Shift+KeyT").is_none(), "no modifier: not one");
        assert!(Combo::parse("Meta+Banana").is_none(), "a key not known");
        assert!(Combo::parse("Meta+Meta+KeyT").is_none(), "a modifier twice");
        assert!(Combo::parse("Hyper+KeyT").is_none() && Combo::parse("").is_none() && Combo::parse("+").is_none());
        assert!(Combo::parse("Meta+F13").is_none(), "only the Swift's F keys: F1–F12 and F19");
        assert_eq!(Combo::parse("Meta++KeyT"), Some(c("Meta+KeyT")), "empty parts skipped, as Swift's split");
        assert!(Combo::parse(" Meta+KeyT").is_none(), "not trimmed, as the Swift's");
        assert_eq!(c("Ctrl+Meta+ArrowRight").to_string(), "⌃⌘ArrowRight", "its name");
        assert_eq!(c("Meta+Shift+Alt+Ctrl+F19").text(), "Ctrl+Alt+Shift+Meta+F19");
        assert!(
            Combo::parse("Alt+Comma").is_some()
                && Combo::parse("Ctrl+F5").is_some()
                && Combo::parse("Meta+Backquote").is_some()
        );
        assert_eq!(c("Ctrl+KeyT").scan_code(), 0x14);
        assert_eq!(c("Ctrl+Alt+ArrowDown").scan_code(), 0xE050);
        assert_eq!(c("Ctrl+Alt+Shift+Meta+KeyA").modifiers().windows(), 0xF);
        assert_eq!(c("Ctrl+KeyT").modifiers().windows(), 2);
        assert!(KEYS.iter().all(|(code, _, _)| Combo::parse(&format!("Alt+{code}")).is_some()));
        assert_eq!(KEYS.len(), 66);
        // The Mac's: Carbon's key codes and modifier bits, both ways.
        assert_eq!(c("Ctrl+Meta+ArrowDown").mac_key_code(), 125);
        assert_eq!(c("Meta+KeyT").mac_key_code(), 17);
        assert_eq!(c("Ctrl+Meta+ArrowDown").modifiers().carbon(), 0x1000 | 0x100);
        assert_eq!(c("Ctrl+Alt+Shift+Meta+F19").modifiers().carbon(), 0x1B00);
        assert_eq!(Combo::from_mac(125, 0x1100), Some(c("Ctrl+Meta+ArrowDown")));
        assert_eq!(Combo::from_mac(17, 0x200), None, "only Shift: not one");
        assert_eq!(Combo::from_mac(0xFF, 0x100), None, "a key not known");
        let codes: HashSet<u16> = KEYS.iter().map(|k| k.2).collect();
        assert_eq!(codes.len(), KEYS.len(), "every key its own Mac code");
        assert!(KEYS.iter().all(|(code, _, _)| Combo::from_mac(c(&format!("Meta+{code}")).mac_key_code(), 0x100)
            == Some(c(&format!("Meta+{code}")))));
    }

    #[test]
    fn commands() {
        for command in AppCommand::ALL {
            assert_eq!(AppCommand::parse(command.name()), Some(command));
        }
        assert!(AppCommand::NextSpace.repeats() && !AppCommand::Palette.repeats() && !AppCommand::NewWindow.repeats());
        assert_eq!(AppCommand::ALL.len(), 44);
        assert_eq!(AppCommand::parse("move-pane-down"), Some(AppCommand::MovePaneDown));
        assert!(
            !AppCommand::FocusPaneLeft.browser_only() && !AppCommand::FocusPaneLeft.repeats(),
            "a split's keys: over any app, once"
        );
        assert_eq!(AppCommand::Space3.space_number(), Some(3));
        assert_eq!(AppCommand::Item9.item_number(), Some(9));
        assert_eq!(AppCommand::Space1.item_number(), None);
        assert_eq!(AppCommand::Palette.space_number(), None);
        let browser_only: Vec<&str> = AppCommand::ALL.iter().filter(|c| c.browser_only()).map(|c| c.name()).collect();
        assert_eq!(
            browser_only,
            [
                "copy-url",
                "focus-address",
                "toggle-pin",
                "reopen-archived",
                "item-1",
                "item-2",
                "item-3",
                "item-4",
                "item-5",
                "item-6",
                "item-7",
                "item-8",
                "item-9",
                "toggle-toolbar"
            ]
        );
        assert_eq!(route(AppCommand::Palette, false, true), KeyRoute::Overlay { name: "palette", repeat: None });
        assert_eq!(
            route(AppCommand::ToggleSidebar, false, false),
            KeyRoute::Overlay { name: "toggle-sidebar", repeat: None }
        );
        assert_eq!(route(AppCommand::NextTab, true, true), KeyRoute::Overlay { name: "next-tab", repeat: Some(true) });
        assert_eq!(route(AppCommand::PrevTab, false, false), KeyRoute::Navigate { action: "prev-tab" });
        assert_eq!(route(AppCommand::PrevSpace, false, true), KeyRoute::Space { dir: -1, action: "prev-space" });
        assert_eq!(route(AppCommand::NewWindow, false, true), KeyRoute::NewWindow);
        assert_eq!(
            command_push("next-tab", Some(false)).to_string(),
            r#"{"type":"command","name":"next-tab","repeat":false}"#
        );
        assert_eq!(command_push("palette", None).to_string(), r#"{"type":"command","name":"palette"}"#);
    }

    #[test]
    fn the_defaults() {
        let mac = default_bindings(Os::MacOs);
        assert_eq!(
            mac.len(),
            AppCommand::ALL.len() - AppCommand::LATER.len(),
            "every command a key by default on the Mac"
        );
        // (Those on no OS yet have none, whatever a person's settings say; the ones they'll have are free.)
        for command in AppCommand::LATER {
            assert_eq!(default_for(*command, Os::MacOs), None, "{command:?}");
            let own = keys(&[(command.name(), &["Meta+F6"])]);
            assert_eq!(bindings_from(&own, Os::MacOs, false).get(&c("Meta+F6")), None, "{command:?}");
            let text = planned(*command, Os::MacOs).expect("one planned");
            assert_eq!(c(text).text(), text, "{command:?}: as it's written");
            assert_eq!(mac.get(&c(text)), None, "{command:?}: free");
            assert!(reserved(Os::MacOs).iter().all(|(r, _)| *r != text), "{command:?}: no menu's");
            assert_eq!(default_for(*command, Os::Windows), None);
        }
        assert_eq!(mac.get(&c("Meta+KeyN")), Some(&AppCommand::NewWindow));
        assert_eq!(mac.values().collect::<HashSet<_>>().len(), mac.len());
        // The Mac app's own, exactly.
        for (command, text) in [
            (AppCommand::CopyUrl, "Shift+Meta+KeyC"),
            (AppCommand::FocusAddress, "Meta+KeyL"),
            (AppCommand::TogglePin, "Meta+KeyD"),
            (AppCommand::ReopenArchived, "Shift+Meta+KeyT"),
            (AppCommand::LittleArc, "Alt+Meta+KeyN"),
            (AppCommand::AddSplit, "Ctrl+Shift+Equal"),
            (AppCommand::Space1, "Ctrl+Digit1"),
            (AppCommand::Space9, "Ctrl+Digit9"),
            (AppCommand::Item1, "Meta+Digit1"),
            (AppCommand::Item9, "Meta+Digit9"),
            (AppCommand::FocusPaneLeft, "Ctrl+Alt+ArrowLeft"),
            (AppCommand::FocusPaneDown, "Ctrl+Alt+ArrowDown"),
            (AppCommand::MovePaneRight, "Ctrl+Alt+Shift+ArrowRight"),
            (AppCommand::MovePaneUp, "Ctrl+Alt+Shift+ArrowUp"),
            (AppCommand::AskIntelligence, "Ctrl+Meta+KeyI"),
            (AppCommand::EditTheme, "Ctrl+Meta+KeyE"),
            (AppCommand::ThemeChanges, "Ctrl+Shift+Meta+KeyE"),
            (AppCommand::NewPrivateWindow, "Shift+Meta+KeyN"),
            (AppCommand::ToggleToolbar, "Shift+Meta+KeyD"),
        ] {
            assert_eq!(mac.get(&c(text)), Some(&command), "{text}");
        }
        let win = default_bindings(Os::Windows);
        assert_eq!(win.len(), 7, "Windows: the first seven only, until its hosted design decides the rest");
        assert_eq!(win.get(&c("Ctrl+KeyT")), Some(&AppCommand::Palette));
        assert_eq!(win.get(&c("Ctrl+Alt+ArrowDown")), Some(&AppCommand::NextTab));
        assert_eq!(win.get(&c("Ctrl+Alt+ArrowLeft")), Some(&AppCommand::PrevSpace));
        assert_eq!(win.get(&c("Alt+KeyS")), Some(&AppCommand::ToggleSidebar));
        assert_eq!(win.get(&c("Ctrl+KeyN")), Some(&AppCommand::NewWindow));
        assert!(win.keys().all(|k| !k.modifiers().contains(Modifiers::META)), "no Windows-key defaults");
    }

    // What Settings shows and resets to (the page's hello `shortcuts`): the core's defaults per OS, exactly the shared
    // fixture the page's and the extension's tests read (tests/shortcut-defaults.test.ts).
    #[test]
    fn settings_defaults_per_os() {
        let path =
            std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../tests/fixtures/shortcut-defaults.json");
        let fixture: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(path).expect("the shared fixture")).expect("its JSON");
        let mac = settings_defaults(Os::MacOs);
        let win = settings_defaults(Os::Windows);
        assert_eq!(mac, fixture["mac"], "the Mac's, as the fixture says");
        assert_eq!(win, fixture["windows"], "Windows', as the fixture says");
        // Each OS's own: Windows' tab and space keys are Ctrl+Alt + arrows, never the Mac's ⌥⌘.
        assert_eq!(mac["defaults"]["next-tab"], "Alt+Meta+ArrowDown");
        assert_eq!(win["defaults"]["next-tab"], "Ctrl+Alt+ArrowDown");
        assert_eq!(win["defaults"]["prev-space"], "Ctrl+Alt+ArrowLeft");
        assert_eq!(win["defaults"]["palette"], "Ctrl+KeyT");
        assert_eq!(win["defaults"]["toggle-sidebar"], "Alt+KeyS");
        assert!(win["defaults"].get("toggle-pin").is_none(), "a command Windows doesn't have yet: none");
        // Every default named, and the same as the keys bound by default.
        for os in [Os::MacOs, Os::Windows] {
            let said = settings_defaults(os);
            let names = said["defaults"].as_object().map(|o| o.len()).unwrap_or(0);
            assert_eq!(names, defaults(os).len());
            for (combo, command) in default_bindings(os) {
                assert_eq!(said["defaults"][command.name()], combo.text(), "{}", command.name());
            }
        }
        // The menu's own combinations: each one a combination, and none a field's default (Settings refuses them).
        for os in [Os::MacOs, Os::Windows] {
            for (text, name) in reserved(os) {
                assert_eq!(Combo::parse(text).map(|c| c.text()).as_deref(), Some(*text), "{name}");
                let held = default_bindings(os).get(&c(text)).copied();
                assert!(held.is_none_or(|c| c == AppCommand::NewWindow), "{name}: {held:?}");
            }
        }
        // A Mac-written combination saved: Windows binds its command's default for it, and Settings reads it so.
        for (name, texts) in win["readAsDefault"].as_object().into_iter().flatten() {
            let command = AppCommand::parse(name).unwrap_or(AppCommand::NewWindow);
            for t in texts.as_array().into_iter().flatten().filter_map(serde_json::Value::as_str) {
                let bound = bindings_from(&keys(&[(&name[..], &[t])]), Os::Windows, false);
                let default = default_for(command, Os::Windows).map(c);
                assert_eq!(bound.iter().find(|(_, v)| **v == command).map(|(k, _)| *k), default, "{name} {t}");
            }
        }
    }

    // The keys Margin holds come from Margin's own settings (the ones its Settings page shows and edits: `shortcuts`,
    // `appKeys`, `sidebarShortcut`), over each OS's defaults: Settings' exact shapes (settings-form.ts saveField, Reset).
    fn settings(v: serde_json::Value) -> serde_json::Map<String, serde_json::Value> {
        v.as_object().cloned().unwrap_or_default()
    }
    fn command_of(b: &Bindings, text: &str) -> Option<AppCommand> {
        b.get(&c(text)).copied()
    }

    #[test]
    fn nothing_changed_in_settings_holds_each_oss_defaults() {
        for os in [Os::MacOs, Os::Windows] {
            assert_eq!(settings_bindings(&settings(serde_json::json!({})), os), default_bindings(os), "{os:?}");
            // (Every other setting, the theme's, the browser's: nothing of the keys.)
            let other = settings(serde_json::json!({ "theme": "pixel", "sidebarPinnedOpen": true, "themes": {} }));
            assert_eq!(settings_bindings(&other, os), default_bindings(os), "{os:?}");
        }
    }

    #[test]
    fn a_shortcut_that_is_only_typing_is_never_held() {
        let s =
            settings(serde_json::json!({ "sidebarShortcut": "Shift+KeyA", "shortcuts": { "nextTab": "Shift+KeyB" },
            "appKeys": { "togglePin": "Shift+KeyD", "copyUrl": "Shift+Alt+KeyC" } }));
        let b = settings_bindings(&s, Os::MacOs);
        assert!(["Shift+KeyA", "Shift+KeyB", "Shift+KeyD"].iter().all(|t| Combo::parse(t).is_none()), "no combination");
        assert!(b.keys().all(|k| k.modifiers() != Modifiers::SHIFT));
        for (text, command) in [
            ("Alt+KeyS", AppCommand::ToggleSidebar),
            ("Alt+Meta+ArrowDown", AppCommand::NextTab),
            ("Meta+KeyD", AppCommand::TogglePin),
        ] {
            assert_eq!(command_of(&b, text), Some(command), "its default holds, as Settings shows");
        }
        assert_eq!(command_of(&b, "Alt+Shift+KeyC"), Some(AppCommand::CopyUrl), "with ⌥ too it's a shortcut");
    }

    #[test]
    fn a_shortcut_changed_in_settings_is_held_its_old_combination_not() {
        let s = settings(serde_json::json!({
            "shortcuts": { "nextTab": "Ctrl+Alt+KeyN", "prevTab": "Alt+Meta+ArrowUp", "nextSpace": "Alt+Meta+ArrowRight", "prevSpace": "Alt+Meta+ArrowLeft" },
            "sidebarShortcut": "Alt+KeyK",
            "appKeys": { "togglePin": "Shift+Meta+KeyP", "spaceDigits": "Ctrl+Alt+Digit1", "paneMove": "Ctrl+Shift+Meta+ArrowLeft" },
        }));
        let mac = settings_bindings(&s, Os::MacOs);
        assert_eq!(command_of(&mac, "Ctrl+Alt+KeyN"), Some(AppCommand::NextTab), "next tab: the one changed");
        assert_eq!(command_of(&mac, "Alt+Meta+ArrowDown"), None, "its default no longer held");
        assert_eq!(command_of(&mac, "Alt+Meta+ArrowUp"), Some(AppCommand::PrevTab));
        assert_eq!(command_of(&mac, "Alt+KeyK"), Some(AppCommand::ToggleSidebar));
        assert_eq!(command_of(&mac, "Alt+KeyS"), None);
        assert_eq!(command_of(&mac, "Shift+Meta+KeyP"), Some(AppCommand::TogglePin));
        assert_eq!(command_of(&mac, "Meta+KeyD"), None, "the pin's ⌘D let go");
        // (A numbered one stands for 1–9, an arrow one for its four.)
        for n in 1..=9 {
            let space = AppCommand::parse(&format!("space-{n}"));
            assert_eq!(command_of(&mac, &format!("Ctrl+Alt+Digit{n}")), space, "space {n}");
            assert_eq!(command_of(&mac, &format!("Ctrl+Digit{n}")), None, "⌃{n} let go");
            assert_eq!(
                command_of(&mac, &format!("Meta+Digit{n}")),
                AppCommand::parse(&format!("item-{n}")),
                "the rows unchanged"
            );
        }
        for (code, end) in [("ArrowLeft", "left"), ("ArrowRight", "right"), ("ArrowUp", "up"), ("ArrowDown", "down")] {
            let moved = AppCommand::parse(&format!("move-pane-{end}"));
            assert_eq!(command_of(&mac, &format!("Ctrl+Shift+Meta+{code}")), moved, "{end}");
            assert_eq!(command_of(&mac, &format!("Ctrl+Alt+Shift+{code}")), None, "{end}'s default let go");
        }
        // (Not named in Settings: as they were. The palette: ⌘T always.)
        assert_eq!(command_of(&mac, "Meta+KeyT"), Some(AppCommand::Palette));
        assert_eq!(command_of(&mac, "Meta+KeyN"), Some(AppCommand::NewWindow));
        assert_eq!(command_of(&mac, "Meta+KeyL"), Some(AppCommand::FocusAddress));

        // Windows: its own defaults under the same settings; a Mac-written one saved is read as its default; the Mac
        // app's own keys aren't on Windows yet, whatever is saved.
        let win = settings_bindings(&s, Os::Windows);
        assert_eq!(command_of(&win, "Ctrl+Alt+KeyN"), Some(AppCommand::NextTab));
        assert_eq!(command_of(&win, "Ctrl+Alt+ArrowDown"), None, "Windows' next-tab default let go");
        assert_eq!(command_of(&win, "Ctrl+Alt+ArrowUp"), Some(AppCommand::PrevTab), "⌥⌘↑ saved: Windows' default");
        assert_eq!(command_of(&win, "Alt+Meta+ArrowUp"), None);
        assert_eq!(command_of(&win, "Alt+KeyK"), Some(AppCommand::ToggleSidebar));
        assert_eq!(command_of(&win, "Ctrl+KeyT"), Some(AppCommand::Palette));
        assert!(win.values().all(|c| default_for(*c, Os::Windows).is_some()), "nothing Windows doesn't have");
        assert_eq!(command_of(&win, "Shift+Meta+KeyP"), None);
    }

    #[test]
    fn an_app_key_turned_off_is_not_held() {
        let s = settings(
            serde_json::json!({ "appKeys": { "togglePin": "", "itemDigits": "", "paneFocus": "", "copyUrl": "Shift+Meta+KeyC" } }),
        );
        let mac = settings_bindings(&s, Os::MacOs);
        let held: HashSet<AppCommand> = mac.values().copied().collect();
        assert!(!held.contains(&AppCommand::TogglePin), "the pin's key off");
        assert!(
            (1..=9).all(|n| !held.contains(&AppCommand::parse(&format!("item-{n}")).unwrap_or(AppCommand::NewWindow))),
            "the rows' off"
        );
        for end in ["left", "right", "up", "down"] {
            assert!(
                !held.contains(&AppCommand::parse(&format!("focus-pane-{end}")).unwrap_or(AppCommand::NewWindow)),
                "{end}"
            );
        }
        assert_eq!(command_of(&mac, "Meta+KeyD"), None, "⌘D free for the app in front");
        assert_eq!(command_of(&mac, "Shift+Meta+KeyC"), Some(AppCommand::CopyUrl));
        assert_eq!(mac.len(), default_bindings(Os::MacOs).len() - 1 - 9 - 4);
    }

    // Held over a page and an app too, the sidebar's key is one more reason to turn one off: every one Settings has can be.
    #[test]
    fn the_sidebars_key_and_the_navigations_can_be_turned_off_too() {
        let s = settings(
            serde_json::json!({ "sidebarShortcut": "", "shortcuts": { "nextTab": "", "prevTab": "Alt+Meta+KeyK" } }),
        );
        for os in [Os::MacOs, Os::Windows] {
            let b = settings_bindings(&s, os);
            let held: HashSet<AppCommand> = b.values().copied().collect();
            assert!(!held.contains(&AppCommand::ToggleSidebar) && !held.contains(&AppCommand::NextTab), "{os:?}");
            assert_eq!(command_of(&b, "Alt+Meta+KeyK"), Some(AppCommand::PrevTab), "{os:?}");
            assert!(held.contains(&AppCommand::NextSpace), "{os:?}: one not named keeps its default");
            assert_eq!(b.len(), default_bindings(os).len() - 2, "{os:?}");
        }
    }

    #[test]
    fn reset_holds_the_defaults_again() {
        // (Reset shortcuts: the core's defaults written back, settings-form.ts resetShortcuts; Windows: `appKeys: {}`.)
        let mac_reset = settings(serde_json::json!({
            "sidebarShortcut": "Alt+KeyS",
            "shortcuts": { "nextTab": "Alt+Meta+ArrowDown", "prevTab": "Alt+Meta+ArrowUp", "nextSpace": "Alt+Meta+ArrowRight", "prevSpace": "Alt+Meta+ArrowLeft" },
            "appKeys": { "focusAddress": "Meta+KeyL", "copyUrl": "Shift+Meta+KeyC", "togglePin": "Meta+KeyD", "reopenArchived": "Shift+Meta+KeyT",
                         "littleArc": "Alt+Meta+KeyN", "addSplit": "Ctrl+Shift+Equal", "spaceDigits": "Ctrl+Digit1", "itemDigits": "Meta+Digit1",
                         "paneFocus": "Ctrl+Alt+ArrowLeft", "paneMove": "Ctrl+Alt+Shift+ArrowLeft" },
        }));
        assert_eq!(settings_bindings(&mac_reset, Os::MacOs), default_bindings(Os::MacOs));
        let win_reset = settings(serde_json::json!({
            "sidebarShortcut": "Alt+KeyS",
            "shortcuts": { "nextTab": "Ctrl+Alt+ArrowDown", "prevTab": "Ctrl+Alt+ArrowUp", "nextSpace": "Ctrl+Alt+ArrowRight", "prevSpace": "Ctrl+Alt+ArrowLeft" },
            "appKeys": {},
        }));
        assert_eq!(settings_bindings(&win_reset, Os::Windows), default_bindings(Os::Windows));
        // (Nothing saved Settings would show as a key, or of another shape: its default, as Settings shows it.)
        let odd = settings(serde_json::json!({
            "shortcuts": { "nextTab": "Banana", "prevTab": 3 },
            "sidebarShortcut": null,
            "appKeys": { "togglePin": "KeyD", "spaceDigits": "Ctrl+KeyS", "paneMove": "Ctrl+Alt+KeyM", "unknown": "Meta+KeyU" },
        }));
        assert_eq!(settings_bindings(&odd, Os::MacOs), default_bindings(Os::MacOs));
        let shapes = settings(serde_json::json!({ "shortcuts": ["Meta+KeyA"], "appKeys": "Meta+KeyD" }));
        assert_eq!(settings_bindings(&shapes, Os::MacOs), default_bindings(Os::MacOs));
    }

    #[test]
    fn the_copys_keys() {
        let from_copy = keys(&[
            ("next-tab", &["Alt+Meta+ArrowDown", "Ctrl+Meta+ArrowDown"]),
            ("toggle-sidebar", &["Alt+KeyK"]),
            ("palette", &[]),
            ("prev-space", &["Banana"]),
        ]);
        let b = bindings_from(&from_copy, Os::MacOs, false);
        assert_eq!(b.get(&c("Alt+Meta+ArrowDown")), Some(&AppCommand::NextTab), "both of a command's");
        assert_eq!(b.get(&c("Ctrl+Meta+ArrowDown")), Some(&AppCommand::NextTab));
        assert_eq!(b.get(&c("Alt+KeyK")), Some(&AppCommand::ToggleSidebar), "the sidebar's own");
        assert_eq!(b.get(&c("Alt+KeyS")), None);
        assert_eq!(b.get(&c("Meta+KeyT")), Some(&AppCommand::Palette), "the palette is always ⌘T");
        assert_eq!(b.get(&c("Alt+Meta+ArrowUp")), Some(&AppCommand::PrevTab), "a command not named keeps its default");
        assert!(!b.values().any(|v| *v == AppCommand::PrevSpace), "a combination that isn't one: none for it");
        let one = bindings_from(&keys(&[("next-tab", &["Meta+KeyT"])]), Os::MacOs, false);
        assert_eq!(one.get(&c("Meta+KeyT")), Some(&AppCommand::NextTab), "one combination, one command (the first)");
        // ⇧⌘L, Safari's own sidebar key.
        let l = c(SAFARI_SIDEBAR_KEY);
        let safari = bindings_from(&HashMap::new(), Os::MacOs, true);
        assert_eq!(safari.get(&l), Some(&AppCommand::ToggleSidebar));
        assert_eq!(safari.get(&c("Alt+KeyS")), Some(&AppCommand::ToggleSidebar), "its own key kept");
        assert_eq!(default_bindings(Os::MacOs).get(&l), None, "not Safari: left alone");
        let taken = bindings_from(&keys(&[("palette", &[SAFARI_SIDEBAR_KEY])]), Os::MacOs, true);
        assert_eq!(taken.get(&l), Some(&AppCommand::Palette), "given to another command, stays that command's");
    }

    #[test]
    fn the_later_commands_not_on_windows_yet() {
        // What the extension's app keys send (app-keys.ts), written for the Mac.
        let copy =
            keys(&[("item-1", &["Meta+Digit1"]), ("copy-url", &["Shift+Meta+KeyC"]), ("space-2", &["Ctrl+Digit2"])]);
        let win = bindings_from(&copy, Os::Windows, false);
        assert!(
            !win.values().any(|v| v.item_number().is_some() || v.space_number().is_some() || *v == AppCommand::CopyUrl),
            "never bound on Windows, whatever the copy sends"
        );
        let mac = bindings_from(&copy, Os::MacOs, false);
        assert_eq!(mac.get(&c("Meta+Digit1")), Some(&AppCommand::Item1));
        assert_eq!(mac.get(&c("Ctrl+Digit2")), Some(&AppCommand::Space2));
        assert_eq!(route(AppCommand::CopyUrl, false, true), KeyRoute::Overlay { name: "copy-url", repeat: None });
    }

    #[test]
    fn held_while_hosting() {
        let all = default_bindings(Os::MacOs);
        let own = keys(&[("toggle-pin", &[]), ("item-1", &["Alt+Meta+Digit1"]), ("space-2", &[])]);
        let moved = bindings_from(&own, Os::MacOs, false);
        assert!(
            !moved.values().any(|v| *v == AppCommand::TogglePin || *v == AppCommand::Space2),
            "one turned off ([]) has none"
        );
        assert_eq!(moved.get(&c("Alt+Meta+Digit1")), Some(&AppCommand::Item1), "a numbered one moved");
        assert_eq!(moved.get(&c("Meta+Digit1")), None);
        assert_eq!(moved.get(&c("Meta+Digit2")), Some(&AppCommand::Item2));
        let native = held(&all, false, false, Some(3), Some(5));
        for k in ["Meta+KeyL", "Meta+KeyD", "Shift+Meta+KeyD", "Meta+Digit1"] {
            assert_eq!(native.get(&c(k)), None, "a native app in front keeps its {k}");
        }
        assert_eq!(native.get(&c("Alt+KeyS")), Some(&AppCommand::ToggleSidebar), "the sidebar's key over an app");
        assert_eq!(native.get(&c("Ctrl+Digit3")), Some(&AppCommand::Space3));
        assert_eq!(native.get(&c("Ctrl+Digit4")), None, "past the window's spaces");
        assert_eq!(native.get(&c("Ctrl+Shift+Equal")), Some(&AppCommand::AddSplit));
        assert_eq!(native.get(&c("Alt+Meta+KeyN")), Some(&AppCommand::LittleArc));
        assert_eq!(
            native.get(&c("Ctrl+Meta+KeyI")),
            Some(&AppCommand::AskIntelligence),
            "about the app as about a page"
        );
        let chrome = held(&all, false, true, Some(3), Some(5));
        assert_eq!(chrome.get(&c("Meta+KeyD")), Some(&AppCommand::TogglePin));
        assert_eq!(chrome.get(&c("Meta+KeyL")), Some(&AppCommand::FocusAddress));
        assert_eq!(chrome.get(&c("Meta+Digit5")), Some(&AppCommand::Item5));
        assert_eq!(chrome.get(&c("Meta+Digit6")), None, "past the sidebar's rows");
        assert_eq!(chrome.get(&c("Alt+KeyS")), Some(&AppCommand::ToggleSidebar), "and over a page");
        assert_eq!(held(&all, true, false, None, None).len(), all.len(), "Margin in front, counts not said: all");
        assert!(
            held(&all, true, false, Some(1), Some(0))
                .values()
                .all(|v| v.item_number().is_none() && v.space_number().unwrap_or(1) <= 1)
        );
    }

    #[test]
    fn a_private_windows_keys_are_its_browsers_and_come_back_in_a_page_of_the_same_browser() {
        let all = held(&default_bindings(Os::MacOs), false, true, Some(3), Some(5));
        let private = held_in_private(&all);
        for k in [
            "Meta+KeyT",
            "Meta+KeyL",
            "Meta+KeyD",
            "Shift+Meta+KeyD",
            "Shift+Meta+KeyC",
            "Shift+Meta+KeyT",
            "Meta+Digit1",
            "Meta+Digit5",
        ] {
            assert!(all.contains_key(&c(k)), "{k}: Margin's over a page");
            assert_eq!(private.get(&c(k)), None, "{k}: the browser's own in its private window");
        }
        assert_eq!(private.get(&c("Ctrl+Meta+KeyI")), None, "Smart Intelligence has no page to be asked of");
        for (k, command) in [
            ("Shift+Meta+KeyN", AppCommand::NewPrivateWindow),
            ("Meta+KeyN", AppCommand::NewWindow),
            ("Alt+Meta+KeyN", AppCommand::LittleArc),
            ("Alt+Meta+ArrowDown", AppCommand::NextTab),
            ("Alt+Meta+ArrowRight", AppCommand::NextSpace),
            ("Ctrl+Digit2", AppCommand::Space2),
            ("Ctrl+Shift+Equal", AppCommand::AddSplit),
            ("Alt+KeyS", AppCommand::ToggleSidebar),
        ] {
            assert_eq!(private.get(&c(k)), Some(&command), "{k}: Margin's, to leave it by");
        }
        // The app-key guard: ⌘W and the like let go there, held again by one call for the page beside it.
        let mut fake = FakeRegistrar::default();
        let mut keys_ = AppShortcuts::new(default_bindings(Os::MacOs), KeyRepeat::default());
        let app = |fake: &FakeRegistrar, k: &str| fake.held.values().any(|h| *h == c(k));
        keys_.set_app_key_guard_in(&mut fake, true, false);
        assert!(app(&fake, "Meta+KeyW") && app(&fake, "Shift+Meta+KeyW") && app(&fake, "Meta+KeyM"));
        keys_.set_app_key_guard_in(&mut fake, true, true);
        assert!(!app(&fake, "Meta+KeyW") && !app(&fake, "Shift+Meta+KeyW") && app(&fake, "Meta+KeyM"));
        keys_.set_app_key_guard_in(&mut fake, true, false);
        assert!(app(&fake, "Meta+KeyW") && app(&fake, "Shift+Meta+KeyW"));
    }

    #[test]
    fn who_gave_its_key_to_another_command_keeps_it() {
        let s = settings(serde_json::json!({ "appKeys": { "copyUrl": "Shift+Meta+KeyN" } }));
        let mac = settings_bindings(&s, Os::MacOs);
        assert_eq!(command_of(&mac, "Shift+Meta+KeyN"), Some(AppCommand::CopyUrl));
        let moved = settings(serde_json::json!({ "appKeys": { "privateWindow": "Alt+Shift+KeyN" } }));
        let mac = settings_bindings(&moved, Os::MacOs);
        assert_eq!(command_of(&mac, "Alt+Shift+KeyN"), Some(AppCommand::NewPrivateWindow));
        assert_eq!(command_of(&mac, "Shift+Meta+KeyN"), None);
        assert_eq!(default_for(AppCommand::NewPrivateWindow, Os::Windows), None, "Windows: none yet");
        // (The toolbar's, the newest: any other's before it, the private window's too.)
        for field in ["privateWindow", "togglePin", "littleArc"] {
            let s = settings(serde_json::json!({ "appKeys": { field: "Shift+Meta+KeyD" } }));
            let its = command_of(&settings_bindings(&s, Os::MacOs), "Shift+Meta+KeyD");
            assert!(its.is_some_and(|c| c != AppCommand::ToggleToolbar), "{field}: {its:?}");
        }
        assert_eq!(default_for(AppCommand::ToggleToolbar, Os::Windows), None, "Windows: no toolbar over the page yet");
    }

    #[test]
    fn the_hosted_gates() {
        let f = |pid: Option<u32>, hosted: bool, open: bool, here: bool| Front {
            pid,
            own: 1,
            hosted,
            window_open: open,
            on_current_space: here,
        };
        assert!(hosted_active(f(Some(1), false, true, false)), "Margin in front with a window");
        assert!(hosted_active(f(Some(20), true, true, true)), "a hosted app, Margin's window on the current Space");
        assert!(!hosted_active(f(Some(20), true, true, false)), "on another Space: let go");
        assert!(!hosted_active(f(Some(30), false, true, true)), "an app Margin doesn't host");
        assert!(!hosted_active(f(Some(1), false, false, true)) && !hosted_active(f(None, true, true, true)));
        let q = |asks: bool, quitting: bool, pid: Option<u32>, hosted: bool, open: bool, here: bool| {
            guards_quit(f(pid, hosted, open, here), asks, quitting)
        };
        assert!(
            q(true, false, Some(20), true, true, true)
                && q(true, false, Some(1), false, true, true)
                && q(true, false, Some(1), false, true, false)
        );
        assert!(!q(true, false, Some(30), false, true, true) && !q(true, false, None, true, true, true));
        assert!(!q(true, false, Some(20), true, true, false), "a hosted app's own window on another Space");
        assert!(!q(true, false, Some(20), true, false, true) && !q(true, false, Some(1), false, false, true));
        assert!(
            q(false, false, Some(20), true, true, true) && !q(false, false, Some(1), false, true, true),
            "asking off: a hosted app still, Margin itself not"
        );
        assert!(!q(true, true, Some(20), true, true, true), "quitting already");
        let a = |quitting: bool, pid: Option<u32>, hosted: bool, open: bool, here: bool| {
            guards_app_keys(f(pid, hosted, open, here), quitting)
        };
        assert!(a(false, Some(20), true, true, true));
        assert!(
            !a(false, Some(1), false, true, true)
                && !a(false, Some(30), false, true, true)
                && !a(false, None, true, true, true)
        );
        assert!(
            !a(false, Some(20), true, false, true)
                && !a(false, Some(20), true, true, false)
                && !a(true, Some(20), true, true, true)
        );
        let linked: HashSet<String> = ["com.apple.Safari".to_string()].into();
        assert!(is_browser_app("com.apple.Safari", &linked) && is_browser_app("com.google.Chrome", &linked));
        assert!(
            is_browser_app("com.google.Chrome.beta", &linked) && is_browser_app("com.microsoft.edgemac.Dev", &linked)
        );
        assert!(!is_browser_app("com.apple.Notes", &linked) && !is_browser_app("com.apple.Terminal", &linked));
        assert_eq!(
            AppKey::ALL.map(|k| k.text()),
            [
                "Meta+KeyW",
                "Shift+Meta+KeyW",
                "Alt+Meta+KeyW",
                "Meta+KeyM",
                "Meta+KeyH",
                "Alt+Meta+KeyH",
                "Ctrl+Meta+KeyF"
            ],
            "never ⌘P or ⌘S: a hosted app's own"
        );
        assert!(
            AppKey::ALL.iter().all(|k| k.combo().modifiers().contains(Modifiers::META) && k.combo().text() == k.text())
        );
    }

    #[test]
    fn on_windows_the_hosted_apps_keys_margin_holds_are_only_ctrl_f4_its_close_tab() {
        // (Tirth, 2026-12-01: Ctrl+W there is the app's own close of a tab or document, never out of Margin; only what
        // would take the window out of Margin is held, Ctrl+F4 here, Alt+F4 by the quit guard.)
        assert_eq!(app_key_combo(AppKey::CloseTab, Os::Windows), Combo::parse("Ctrl+F4"));
        assert!(
            AppKey::ALL.iter().filter(|k| **k != AppKey::CloseTab).all(|k| app_key_combo(*k, Os::Windows).is_none())
        );
        assert_eq!(app_key_combo(AppKey::CloseTab, Os::MacOs), Combo::parse("Meta+KeyW"), "the Mac's as before");
        let mut fake = FakeRegistrar::default();
        let mut keys_ =
            AppShortcuts::new(default_bindings(Os::Windows), KeyRepeat::default()).with_quit_keys(Os::Windows);
        assert!(keys_.set_app_key_guard(&mut fake, true).is_empty());
        assert_eq!(fake.held.values().copied().collect::<Vec<_>>(), [c("Ctrl+F4")], "Ctrl+W left to the app");
        let id = fake.id("Ctrl+F4");
        assert_eq!(id, AppShortcuts::APP_KEY_ID_BASE, "Close Tab's id, as on the Mac");
        assert_eq!(keys_.press(id, 0.0), Some(Hit::AppKey(AppKey::CloseTab)));
        keys_.set_app_key_guard(&mut fake, false);
        assert!(fake.held.is_empty());
        assert_eq!(keys_.press(id, 0.0), None, "let go: the front app's again");
    }

    #[test]
    fn open_in_is_margins_only_while_a_quick_window_has_the_keys() {
        // (Little Arc's ⌘O, Open in ⟨space⟩: Margin's only while a quick window of its is the front app's window;
        // anywhere else ⌘O is the app's own, Safari's Open File… included. Tirth, 2026-12-05.)
        assert!(guards_quick_keys(true, false));
        assert!(!guards_quick_keys(false, false), "another window or app in front: the app's own");
        assert!(!guards_quick_keys(true, true), "Margin quitting: let go");
        let mut fake = FakeRegistrar::default();
        let mut keys_ = AppShortcuts::new(default_bindings(Os::MacOs), KeyRepeat::default());
        assert!(keys_.set_quick_key_guard(&mut fake, true).is_empty());
        assert_eq!(fake.held.values().copied().collect::<Vec<_>>(), [c("Meta+KeyO")]);
        let o = fake.id("Meta+KeyO");
        assert_eq!(o, AppShortcuts::QUICK_KEY_ID);
        assert_eq!(keys_.press(o, 0.0), Some(Hit::QuickOpen));
        keys_.set_quick_key_guard(&mut fake, false);
        assert!(fake.held.is_empty());
        assert_eq!(keys_.press(o, 0.0), None, "let go: the front app's again");
    }

    #[test]
    fn the_quit_guard_by_the_oss_own_keys() {
        // (Windows: Alt+F4 asks Margin's quit first, as ⌘Q does on the Mac: Tirth, 2026-11-30.)
        assert_eq!(quit_keys(Os::Windows), &[("Alt+F4", false)]);
        assert_eq!(quit_keys(Os::MacOs), &QUIT_KEYS[..], "the Mac's unchanged");
        let mut fake = FakeRegistrar::default();
        let mut keys_ =
            AppShortcuts::new(default_bindings(Os::Windows), KeyRepeat::default()).with_quit_keys(Os::Windows);
        assert!(keys_.set_quit_guard(&mut fake, true).is_empty());
        assert_eq!(fake.held.values().copied().collect::<Vec<_>>(), vec![c("Alt+F4")], "Alt+F4 alone");
        let id = fake.id("Alt+F4");
        assert_eq!(keys_.press(id, 0.0), Some(Hit::Quit { keep_windows: false }));
        assert_eq!(keys_.press(id + 1, 0.0), None, "no second quit key on Windows");
        keys_.set_quit_guard(&mut fake, false);
        assert!(fake.held.is_empty() && keys_.press(id, 0.0).is_none(), "let go: the front app's again");
        // (Built without a table: the Mac's, as before.)
        let mut mac = AppShortcuts::new(default_bindings(Os::MacOs), KeyRepeat::default());
        let mut fake = FakeRegistrar::default();
        mac.set_quit_guard(&mut fake, true);
        assert_eq!(fake.held.len(), 2);
    }
    #[test]
    fn the_guards_held_apart() {
        let mut fake = FakeRegistrar::default();
        let mut keys_ = AppShortcuts::new(default_bindings(Os::MacOs), KeyRepeat::default());
        assert!(keys_.set_quit_guard(&mut fake, true).is_empty());
        assert_eq!(fake.held.len(), 2, "⌘Q and ⌥⌘Q, apart from Margin's keys (none held)");
        let q = *fake.held.iter().find(|(_, c_)| **c_ == c("Meta+KeyQ")).map(|(id, _)| id).expect("⌘Q held");
        let oq = *fake.held.iter().find(|(_, c_)| **c_ == c("Alt+Meta+KeyQ")).map(|(id, _)| id).expect("⌥⌘Q held");
        assert_eq!(keys_.press(q, 0.0), Some(Hit::Quit { keep_windows: false }));
        assert_eq!(keys_.press(oq, 0.0), Some(Hit::Quit { keep_windows: true }));
        keys_.set_active(&mut fake, true);
        keys_.set_active(&mut fake, false);
        assert!(fake.held.len() == 2 && keys_.guards_quit(), "Margin's keys coming and going leave it held");
        assert!(keys_.set_app_key_guard(&mut fake, true).is_empty());
        assert_eq!(fake.held.len(), 2 + 7);
        let w = *fake.held.iter().find(|(_, c_)| **c_ == c("Meta+KeyW")).map(|(id, _)| id).expect("⌘W held");
        let m = *fake.held.iter().find(|(_, c_)| **c_ == c("Meta+KeyM")).map(|(id, _)| id).expect("⌘M held");
        assert_eq!(keys_.press(w, 0.0), Some(Hit::AppKey(AppKey::CloseTab)));
        assert_eq!(keys_.press(m, 0.0), Some(Hit::AppKey(AppKey::Minimize)));
        keys_.set_quit_guard(&mut fake, false);
        assert_eq!(keys_.press(q, 0.0), None, "let go: the front app's again");
        assert_eq!(fake.held.len(), 7);
        keys_.set_app_key_guard(&mut fake, false);
        assert!(fake.held.is_empty() && keys_.press(w, 0.0).is_none());
        fake.taken = vec![c("Meta+KeyQ")];
        assert_eq!(keys_.set_quit_guard(&mut fake, true), vec![c("Meta+KeyQ")], "another app's: said");
        // Margin's own keys through press, as through hit.
        keys_.set_active(&mut fake, true);
        let t = keys_.bindings().iter().position(|(c_, _)| *c_ == c("Meta+KeyT")).expect("⌘T bound");
        assert_eq!(
            keys_.press(u32::try_from(t).expect("an id"), 0.0),
            Some(Hit::Command(Run { command: AppCommand::Palette, is_repeat: false }))
        );
    }

    #[test]
    fn the_guards_go_by_the_letter_the_layout_types() {
        let mut fake = FakeRegistrar::default();
        let mut keys_ = AppShortcuts::new(default_bindings(Os::MacOs), KeyRepeat::default());
        keys_.set_quit_guard(&mut fake, true);
        keys_.set_app_key_guard(&mut fake, true);
        let held = |fake: &FakeRegistrar| fake.held.values().map(Combo::text).collect::<HashSet<_>>();
        let us = held(&fake);
        // A French keyboard: W where a US one has Z, Q where it has A, M where it has the semicolon.
        let french: HashMap<String, u16> =
            [("KeyW", 6), ("KeyQ", 0), ("KeyM", 41), ("KeyH", 4), ("KeyF", 3), ("KeyO", 31)]
                .map(|(l, n)| (l.to_string(), n))
                .into();
        assert!(keys_.set_letters(&mut fake, letters_from_mac(&french)).is_empty());
        let now = held(&fake);
        for k in ["Meta+KeyZ", "Shift+Meta+KeyZ", "Alt+Meta+KeyZ", "Meta+KeyA", "Alt+Meta+KeyA", "Meta+Semicolon"] {
            assert!(now.contains(k), "{k} held: {now:?}");
        }
        for k in ["Meta+KeyW", "Meta+KeyQ", "Meta+KeyM"] {
            assert!(!now.contains(k), "{k} is another letter there: {now:?}");
        }
        assert_eq!(now.len(), us.len());
        assert_eq!(keys_.press(fake.id("Meta+KeyZ"), 0.0), Some(Hit::AppKey(AppKey::CloseTab)));
        assert_eq!(keys_.press(fake.id("Meta+KeyA"), 0.0), Some(Hit::Quit { keep_windows: false }));
        // The same layout said again: nothing done. Margin's own keys stay where they were recorded.
        let before = fake.registrations;
        keys_.set_letters(&mut fake, letters_from_mac(&french));
        assert_eq!(fake.registrations, before);
        keys_.set_active(&mut fake, true);
        assert!(held(&fake).contains("Meta+KeyT"));
        keys_.set_active(&mut fake, false);
        // A guard taken later goes by it too, and all are let go as they were taken.
        keys_.set_quick_key_guard(&mut fake, true);
        keys_.set_letters(&mut fake, Letters::from([("KeyO", "KeyS"), ("KeyW", "Comma")]));
        assert!(held(&fake).contains("Meta+KeyS") && held(&fake).contains("Meta+Comma"));
        assert!(held(&fake).contains("Meta+KeyQ"), "one not named: its own place");
        keys_.set_quick_key_guard(&mut fake, false);
        keys_.set_quit_guard(&mut fake, false);
        keys_.set_app_key_guard(&mut fake, false);
        assert!(fake.held.is_empty(), "{:?}", fake.held);
        // (A key of the layout's that isn't one Margin knows: the letter stays at its own place.)
        assert!(letters_from_mac(&HashMap::from([("KeyW".to_string(), 200)])).is_empty());
    }

    #[test]
    fn the_copys_keys_on_windows() {
        // What a Chrome copy sends today (link.ts keyBindings with capabilities.ts's chrome defaults).
        let chrome = keys(&[
            ("next-tab", &["Ctrl+Meta+ArrowDown"]),
            ("prev-tab", &["Ctrl+Meta+ArrowUp"]),
            ("next-space", &["Ctrl+Meta+ArrowRight"]),
            ("prev-space", &["Ctrl+Meta+ArrowLeft"]),
            ("palette", &["Meta+KeyT"]),
            ("toggle-sidebar", &["Alt+KeyS"]),
        ]);
        let b = bindings_from(&chrome, Os::Windows, false);
        assert_eq!(b, default_bindings(Os::Windows), "the Mac-written ones are the Windows defaults");
        assert_eq!(b.get(&c("Meta+KeyT")), None, "never Win+T (the taskbar's)");
        assert_eq!(b.get(&c("Ctrl+ArrowDown")), None, "never Ctrl+arrows (every app's text keys)");
        // Recorded in Settings on Windows: as written, Meta the Windows key.
        let recorded =
            keys(&[("next-tab", &["Ctrl+Shift+KeyJ"]), ("prev-tab", &["Meta+KeyK"]), ("palette", &["Ctrl+KeyP"])]);
        let r = bindings_from(&recorded, Os::Windows, false);
        assert_eq!(r.get(&c("Ctrl+Shift+KeyJ")), Some(&AppCommand::NextTab));
        assert_eq!(r.get(&c("Meta+KeyK")), Some(&AppCommand::PrevTab), "a Windows-key recording kept");
        assert_eq!(r.get(&c("Ctrl+KeyP")), Some(&AppCommand::Palette));
        assert_eq!(r.get(&c("Ctrl+KeyT")), Some(&AppCommand::Palette), "the palette always Ctrl+T too");
        assert_eq!(r.get(&c("Ctrl+Alt+ArrowDown")), None, "a command named keeps only what it names");
        // A Mac-written combination named for another command isn't translated.
        let odd = bindings_from(&keys(&[("next-tab", &["Meta+KeyT"])]), Os::Windows, false);
        assert_eq!(odd.get(&c("Meta+KeyT")), Some(&AppCommand::NextTab));
        // The front window's page in full screen: only the tab and space keys.
        let video = bindings_for_front(&HashMap::new(), Os::Windows, false, true);
        assert_eq!(video.len(), 4);
        assert!(video.values().all(|c| c.repeats()));
    }

    #[test]
    fn the_gate() {
        let linked: HashSet<u32> = [10].into();
        assert!(active(Some(10), &linked, true), "the linked browser in front with its overlay");
        assert!(!active(Some(11), &linked, true), "another app in front");
        assert!(!active(Some(10), &linked, false), "its front window without an overlay");
        assert!(!active(None, &linked, true), "nothing in front");
        assert!(keys_held(Some(10), &linked, false, true, 99), "mid-switch: the browser in front");
        assert!(keys_held(Some(99), &linked, false, true, 99), "mid-switch: Margin itself in front");
        assert!(!keys_held(Some(11), &linked, false, true, 99), "mid-switch: another app");
        assert!(!keys_held(Some(10), &linked, false, false, 99));
    }

    #[test]
    fn the_front_overlay_kept_a_moment() {
        let mut f: KeysFront<&str> = KeysFront::new();
        assert_eq!(f.front(None, Some(10), 0.0, |_| true), None, "none yet");
        assert_eq!(f.front(Some(("w1", 10)), Some(10), 1.0, |_| true), Some("w1"));
        assert_eq!(f.front(None, Some(10), 1.9, |_| true), Some("w1"), "within the grace");
        assert_eq!(f.front(None, Some(10), 2.0, |_| true), None, "past it");
        assert_eq!(f.front(None, Some(11), 1.5, |_| true), None, "another app in front");
        assert_eq!(f.front(None, Some(10), 1.5, |_| false), None, "its overlay not shown");
    }

    #[test]
    fn held_and_let_go() {
        let mut fake = FakeRegistrar::default();
        let mut keys_ = AppShortcuts::new(default_bindings(Os::MacOs), KeyRepeat::default());
        assert!(fake.held.is_empty() && !keys_.is_active(), "not held at first");
        keys_.set_active(&mut fake, true);
        let all = AppCommand::ALL.len() - AppCommand::LATER.len(); // (those have no key yet)
        assert!(fake.held.len() == all && keys_.is_active(), "held while active");
        keys_.set_active(&mut fake, true);
        assert_eq!(fake.registrations, all, "not registered twice");
        let next_tab = fake.id("Alt+Meta+ArrowDown");
        assert_eq!(keys_.hit(next_tab, 0.0).map(|r| r.command), Some(AppCommand::NextTab), "a key: its command");
        keys_.set_active(&mut fake, false);
        assert!(fake.held.is_empty() && !keys_.is_active(), "let go");
        assert_eq!(keys_.hit(next_tab, 0.0), None, "a stray hit after letting go: nothing");
        assert_eq!(keys_.hit(999, 0.0), None);
        fake.taken = vec![c("Meta+KeyT")];
        let taken = keys_.set_active(&mut fake, true);
        assert!(
            fake.held.len() == all - 1 && keys_.unavailable() == [c("Meta+KeyT")],
            "one another app holds: the rest still Margin's"
        );
        assert_eq!(taken, vec![(c("Meta+KeyT"), AppCommand::Palette)]);
        fake.taken = vec![];
        let from_copy = bindings_from(
            &keys(&[
                ("next-tab", &["Alt+Meta+ArrowDown", "Ctrl+Meta+ArrowDown"]),
                ("toggle-sidebar", &["Alt+KeyK"]),
                ("palette", &[]),
            ]),
            Os::MacOs,
            false,
        );
        keys_.rebind(&mut fake, from_copy.clone());
        assert!(keys_.is_active());
        let held: HashSet<Combo> = fake.held.values().copied().collect();
        assert_eq!(held, from_copy.keys().copied().collect(), "new keys while held: held at once");
        assert_eq!(fake.held.len(), from_copy.len());
        let toggle = fake.id("Alt+KeyK");
        assert_eq!(
            keys_.hit(toggle, 0.0).map(|r| r.command),
            Some(AppCommand::ToggleSidebar),
            "a new key: its command"
        );
        let before = fake.registrations;
        keys_.rebind(&mut fake, from_copy);
        assert_eq!(fake.registrations, before, "the same keys again: nothing registered again");
        keys_.set_active(&mut fake, false);
        assert!(fake.held.is_empty(), "let go after a rebind: none held");
        keys_.rebind(&mut fake, default_bindings(Os::MacOs));
        assert!(fake.held.is_empty() && !keys_.is_active(), "new keys while let go: none held");
    }

    #[test]
    fn a_rebind_keeps_the_keys_it_still_holds_and_a_held_keys_repeat() {
        // (Tirth, 2026-11-25: holding ⌥⌘↓ stopped as the run went from a Safari tab to an app. The keys Margin holds
        // change with the app in front, a browser's ⌘L and ⌘D or not: each such rebind let go of every key and took
        // them again, which ended the held key's repeat and let go of the very key being held. Now a rebind lets go
        // only of the keys it drops and takes only those it adds; a key kept keeps its id, held throughout.)
        let rep = KeyRepeat { delay: 0.4, interval: 0.05 };
        let mut fake = FakeRegistrar::default();
        let with_browser = default_bindings(Os::MacOs);
        let without: Bindings = with_browser.iter().filter(|(_, a)| !a.browser_only()).map(|(c, a)| (*c, *a)).collect();
        assert!(without.len() < with_browser.len(), "the browser's keys are some of them");
        let mut keys_ = AppShortcuts::new(with_browser.clone(), rep);
        keys_.set_active(&mut fake, true);
        let down = fake.id("Alt+Meta+ArrowDown");
        assert_eq!(keys_.hit(down, 0.0).map(|r| r.is_repeat), Some(false));
        assert!(keys_.tick(0.4, |_| true).is_some_and(|r| r.is_repeat), "repeating");
        // An app in front now: the browser's keys go, the rest are kept.
        let registered = fake.registrations;
        keys_.rebind(&mut fake, without.clone());
        assert_eq!(fake.registrations, registered, "nothing taken again: every key kept is held as it was");
        assert_eq!(fake.id("Alt+Meta+ArrowDown"), down, "the held key: the same id, never let go");
        let held: HashSet<Combo> = fake.held.values().copied().collect();
        assert_eq!(held, without.keys().copied().collect(), "the browser's keys let go");
        assert!(keys_.tick(0.45, |_| true).is_some_and(|r| r.is_repeat), "its repeat goes on through the rebind");
        // Safari in front again: the browser's keys taken again, nothing else.
        keys_.rebind(&mut fake, with_browser.clone());
        assert_eq!(fake.registrations, registered + (with_browser.len() - without.len()), "only the added keys taken");
        assert_eq!(fake.id("Alt+Meta+ArrowDown"), down);
        assert!(keys_.tick(0.5, |_| true).is_some_and(|r| r.is_repeat), "still repeating");
        let copy = fake.id("Meta+KeyL");
        assert!(keys_.hit(copy, 0.6).is_some(), "an added key: its command");
        // A rebind that drops the held key itself: its repeat ends.
        let mut keys_ = AppShortcuts::new(with_browser.clone(), rep);
        let mut fake = FakeRegistrar::default();
        keys_.set_active(&mut fake, true);
        let down = fake.id("Alt+Meta+ArrowDown");
        keys_.hit(down, 0.0);
        let no_next: Bindings =
            with_browser.iter().filter(|(_, a)| **a != AppCommand::NextTab).map(|(c, a)| (*c, *a)).collect();
        keys_.rebind(&mut fake, no_next);
        assert_eq!(keys_.tick(0.4, |_| true), None, "its key dropped: no repeat");
        assert_eq!(keys_.next_tick(), None);
        // A kept key another app held is tried again at a rebind (as each time the keys are taken).
        let mut keys_ = AppShortcuts::new(with_browser.clone(), rep);
        let mut fake = FakeRegistrar { taken: vec![c("Meta+KeyT")], ..FakeRegistrar::default() };
        keys_.set_active(&mut fake, true);
        assert_eq!(keys_.unavailable(), [c("Meta+KeyT")]);
        fake.taken.clear();
        keys_.rebind(&mut fake, without);
        assert!(keys_.unavailable().is_empty() && fake.id("Meta+KeyT") != u32::MAX, "taken again once free");
    }

    #[test]
    fn a_held_key_repeats() {
        let rep = KeyRepeat { delay: 0.4, interval: 0.05 };
        let mut fake = FakeRegistrar::default();
        let mut held = AppShortcuts::new(default_bindings(Os::MacOs), rep);
        held.set_active(&mut fake, true);
        let down = fake.id("Alt+Meta+ArrowDown");
        let mods = |_: Modifiers| true;
        assert_eq!(
            held.hit(down, 10.0),
            Some(Run { command: AppCommand::NextTab, is_repeat: false }),
            "once at the press"
        );
        assert_eq!(held.next_tick(), Some(10.4), "again after the delay");
        assert_eq!(held.tick(10.3, mods), None, "not before it");
        let mut runs = vec![];
        for _ in 0..3 {
            let at = held.next_tick().unwrap_or(f64::INFINITY);
            runs.extend(held.tick(at, mods));
        }
        assert_eq!(runs.len(), 3);
        assert!(runs.iter().all(|r| r.is_repeat && r.command == AppCommand::NextTab), "the rest repeats");
        assert!((held.next_tick().unwrap_or(0.0) - 10.55).abs() < 1e-9, "then at the rate");
        held.release(down);
        assert_eq!(held.next_tick(), None, "let go: no more");
        held.hit(down, 20.0);
        assert_eq!(held.tick(20.4, |_| false), None, "the release missed, the modifiers up: it stops");
        assert_eq!(held.next_tick(), None);
        let palette = fake.id("Meta+KeyT");
        assert_eq!(held.hit(palette, 30.0).map(|r| r.command), Some(AppCommand::Palette));
        assert_eq!(held.next_tick(), None, "the palette key doesn't repeat");
        assert_eq!(held.os_repeat(palette), None, "nor by the OS's repeat");
        assert_eq!(
            held.os_repeat(down),
            Some(Run { command: AppCommand::NextTab, is_repeat: true }),
            "the OS's repeat"
        );
        held.hit(down, 40.0);
        held.set_active(&mut fake, false);
        assert_eq!(held.tick(41.0, mods), None, "keys let go (another app in front): the repeat stops");
        assert_eq!(held.os_repeat(down), None);
        // The OS's delay and rate, at their least.
        let mut quick = AppShortcuts::new(default_bindings(Os::MacOs), KeyRepeat { delay: 0.0, interval: 0.0 });
        quick.set_active(&mut fake, true);
        let d = fake.id("Alt+Meta+ArrowDown");
        quick.hit(d, 0.0);
        assert_eq!(quick.next_tick(), Some(0.05));
        quick.tick(0.05, mods);
        assert!((quick.next_tick().unwrap_or(0.0) - 0.07).abs() < 1e-9);
        // Another press while one repeats: the new one's.
        let up = fake.id("Alt+Meta+ArrowUp");
        quick.hit(up, 1.0);
        quick.release(d);
        assert_eq!(quick.tick(1.05, mods).map(|r| r.command), Some(AppCommand::PrevTab));
    }

    #[test]
    fn windows_key_repeat() {
        let slow = KeyRepeat::windows(3, 0);
        assert!((slow.delay - 1.0).abs() < 1e-9 && (slow.interval - 0.4).abs() < 1e-9);
        let fast = KeyRepeat::windows(0, 31);
        assert!((fast.delay - 0.25).abs() < 1e-9 && (fast.interval - 1.0 / 30.0).abs() < 1e-9);
        assert_eq!(KeyRepeat::windows(9, 99), KeyRepeat::windows(3, 31), "clamped");
    }
}
