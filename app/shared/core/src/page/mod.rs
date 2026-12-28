//! Margin's own window's page (docs/CORE-REFACTOR.md step 3 part 11 and part 7's page area; MarginWindowController.swift's
//! decisions): one per Margin window, owned by the OS's window (the Mac's MarginWindowController, through margin-ffi's
//! page object). What its page card shows and when, where the hosted windows show through and what's around them, how
//! it's kept in front of them, and the page area its page's layout makes:
//!
//! - **The page card's state** (`empty`, `loading`, `shown`, `elsewhere`, `minimized`, `outside`, `failed`): hosting, with a window hosted and ready
//!   (no slow step, no show under way) `shown`, else `loading`; not hosting, its card when its item is in another
//!   window, else the launcher (`empty`). Into `loading` from neither `loading` nor `elsewhere`, for a show not known to
//!   be slow, what's drawn stays for the loader's grace (a deadline: the caller's one timer calls `grace_over` then);
//!   the engine's own slow step is `loading` at once.
//! - **The holes** ([`holes`]): one host's hole (its window's bounds in the page area, the page area while it follows a
//!   drag, the old hole while the grace runs) or several visible hosts' (each one's window in its rect, a card's whole
//!   rect a cut), the corners rounded where they meet the page card's, the ground's cut-outs, the pointer's slot
//!   ([`PagePointer`]) and the holes the pane click tap reads.
//! - **The ground's colour** ([`fill`]): the colour most of the page card's corners have, while hosting.
//! - **In front** ([`front`]): the window's level and order, and the poll's read at rest.
//! - **The page area** ([`area`]): from the page's layout report (protocol.rs `PageLayout`, its bytes parsed here),
//!   the hosted window's placement, the launcher's, a split's panes.
//!
//! Sans IO: the window server's reads (a hosted window's bounds) are the caller's, made where the Swift made them and
//! handed in before the decision that needs them; the panel, its level and order, the ground's drawing, the keys and
//! the pushes are the caller's, carried out from the answers in their order. Nothing allocated on a drag's frames once
//! the buffers have grown, the layout report's parse among them (report.rs: read into the layout kept, no `Value`).

pub mod area;
pub mod cover;
pub mod drawn;
pub mod features;
pub mod fill;
pub mod front;
pub mod hello;
pub mod hidden;
pub mod holes;
pub mod press;
pub mod push;
pub mod report;
pub mod said;

use crate::geometry::{Rect, cg};
use crate::host::layout::{self, Placement};
use crate::passthrough::{Cg, Edges, Holes, PagePointer, Placed};
use crate::protocol::{PageLayout, PagePane};
use fill::Rgba;
use front::{Front, KeepFront, Mechanism};
use holes::Piece;

/// The loader's grace for a show (seconds): what's drawn stays this long before the loader comes, so a quick show is
/// never seen as a loader's flash.
pub const LOADER_GRACE: f64 = 0.12;
/// The grace for a switch to an item whose host is open already (an app parked, its Safari window there, a tab in the
/// window shown): measured on the real Mac, 2026-11-25, 30-190 ms for an app (the next one made active first), 33-310
/// ms for a tab (Safari's copy asked, slower while Safari is in the background). Past it the loader says it's under
/// way; under it, a switch shows the next page straight over the last one, no loader's flash between.
pub const SWITCH_GRACE: f64 = 0.4;

/// How long a show is expected to take (the session knows; the page's grace follows): `Quick`, a switch to an item
/// whose host is open already (the switch grace); `Usual`, a first open (the loader's grace); `Slow`, known to take a
/// while (no grace: the loader at once).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pace {
    Quick,
    Usual,
    Slow,
}

/// The page card's state as its page is told (`m-page-state` on the theme's root).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum PageState {
    #[default]
    Empty,
    Loading,
    Shown,
    Elsewhere,
    /// Its item's app has only minimized windows (Tirth, 2026-12-03): the card says so, with a way to bring it back
    /// when its window can be restored (`minimized_restorable`).
    Minimized,
    /// Its item's app is open outside Margin with a window of the person's (Tirth, 2026-12-07): the card says so, with
    /// Open in Margin, which takes that window in (session/outside.rs).
    Outside,
    /// Its item couldn't be shown: the card says so, why in plain words, and the one thing that helps (session/failed.rs).
    Failed,
}

impl PageState {
    pub fn as_str(self) -> &'static str {
        match self {
            PageState::Empty => "empty",
            PageState::Loading => "loading",
            PageState::Shown => "shown",
            PageState::Elsewhere => "elsewhere",
            PageState::Minimized => "minimized",
            PageState::Outside => "outside",
            PageState::Failed => "failed",
        }
    }
}

/// A visible host's roles (HostRole): main, a split's pane, the preview card.
pub mod role {
    pub const MAIN: u8 = 0;
    pub const PANE: u8 = 1;
    pub const CARD: u8 = 2;
}

/// A visible host's window while several are (HostShownWindow, the part the page reads): its window, its rect (its
/// pane, its hole), its place back to front, its role, whether it's the focused one.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
#[repr(C)]
pub struct Shown {
    pub window: i64,
    pub rect: Rect,
    pub z: i64,
    pub role: u8,
    pub focused: bool,
}

/// A hole the pointer goes through to while several hosts are visible, with its window (the pane click tap's).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
#[repr(C)]
pub struct PaneHole {
    pub rect: Rect,
    pub window: i64,
    pub card: bool,
}

/// One cut-out of the ground (in the content, top left), its corners (none: square).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
#[repr(C)]
pub struct GroundHole {
    pub rect: Rect,
    pub radii: [f64; 4],
    pub has_radii: bool,
}

/// The ground as a placing of the holes leaves it: filled with no hole (the panel's own background the fill: the page
/// card covered), filled around one hole, or around several.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Ground {
    #[default]
    None,
    One,
    Several,
}

/// What a placing of the holes did: the ground (its fill the ground colour, else the window's own), the slot and catch
/// region changed.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct HolePlaced {
    pub ground: Ground,
    pub fill: Option<Rgba>,
    pub placed: Placed,
}

/// What a settling of the page card's state did.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Settled {
    /// The grace began (its deadline `grace_until`): what's drawn stays; `hole_again`, it was shown: its hole placed
    /// again (it follows the window shown).
    Grace { hole_again: bool },
    /// The state applied.
    Applied(Applied),
}

/// The state applied: whether it, its label or its app changed (its page told), and whether it's `shown` (the keys let
/// go of, unless a field of Margin's wants them).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Applied {
    pub changed: bool,
    pub shown: bool,
}

/// What `set_hosted` found: the same window as before (`Moved`, a window: its bounds read again, as placed again) or
/// none as before, or another.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HostedSaid {
    Same,
    Moved,
    Changed,
}

/// A layout report taken: whether it was one, and whether a split's panes changed with it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct LayoutSaid {
    pub taken: bool,
    pub panes_changed: bool,
}

/// One Margin window's page.
#[derive(Debug)]
pub struct Page {
    /// Its pointer: the slot, the catch region, the way each pointer event goes (passthrough.rs).
    pub pointer: PagePointer,
    pub front: Front,
    grace: f64,
    switch_grace: f64,
    startup_label: String,
    layout: Option<PageLayout>,
    // (The next report's buffers: the layout before this one.)
    spare: PageLayout,
    layout_ground: Option<Rgba>,
    /// The layout's `under` read (its loader's colour), None: not said or not a colour.
    layout_under: Option<Rgba>,
    hits: Vec<Rect>,
    capture_all: bool,
    full_screen: bool,
    /// It hosts as it is, windowed too (Windows): `set_hosts_windowed`.
    hosts_windowed: bool,
    hosting: bool,
    hosted: Option<i64>,
    /// A hosted window its row's close took out of sight (`hosted_closed`): no hole of it is kept or opened, the grace's
    /// hole kept from before neither, until a window is said hosted or it is said visible again.
    closed: Option<i64>,
    /// What the page was last told of `page_slides` (the hello's, then each `pageSlides`): a change said once.
    slides_said: std::cell::Cell<bool>,
    /// A field of Margin's wants the keys (the page's `focus`: press.rs).
    field_keys: bool,
    hosted_frame: Option<Rect>,
    /// The hosted window's own corners as the window server draws it (top-left, top-right, bottom-right, bottom-left;
    /// none: square, as a window in full screen is).
    hosted_corners: [f64; 4],
    /// The ground the last placing of the holes left (what `ground_holes_message` says).
    ground_said: Ground,
    /// The last placing left one hole short of the page area (`backdrop_ground`).
    hole_inside: bool,
    /// The shown window's top band lying under Margin's window (the covered route: `set_band`), page points.
    band: Option<f64>,
    /// The band drawn above a Chrome or Edge pane stacked below another (set_pane_band), page points.
    pane_band: Option<f64>,
    /// The hosted window's own caption buttons (`set_hosted_buttons`), and each visible host's (`set_buttons`).
    hosted_buttons: Option<Rect>,
    buttons: Vec<(i64, Rect)>,
    loading: Option<String>,
    loading_app: Option<String>,
    showing: Option<String>,
    showing_app: Option<String>,
    showing_pace: Pace,
    /// The browser's copy asked to show it is slow (the session's `set_copy_slow`): its loader says so.
    copy_slow: bool,
    elsewhere: Option<String>,
    elsewhere_app: Option<String>,
    /// `setMinimized`'s card: the item whose app has only minimized windows, its app, and whether its window can be
    /// brought back.
    minimized: Option<String>,
    minimized_app: Option<String>,
    minimized_restorable: bool,
    /// `setOutside`'s card: the item whose app is open outside Margin, its app, and what its quit is waiting for.
    outside: Option<String>,
    outside_app: Option<String>,
    outside_why: Option<String>,
    /// `setFailed`'s card: the item that couldn't be shown, its app, and why (a code the page has the words for).
    failed: Option<String>,
    failed_app: Option<String>,
    failed_why: Option<String>,
    stuck: Option<String>,
    state: PageState,
    loader: Option<String>,
    loader_app: Option<String>,
    /// What the page was told of the minimized card's way back (`minimized_restorable`): its change alone is news too.
    loader_restorable: bool,
    /// The outside or failed card's `why`, as the page was told it.
    loader_why: Option<String>,
    grace_until: Option<f64>,
    page_rect: Option<Rect>,
    page_radius: f64,
    visible: Vec<Shown>,
    frames: Vec<(i64, Rect)>,
    following: bool,
    /// The hosted window's bounds read in this follow (`set_follow_frame`; none: none read, the page area then).
    follow_frame: Option<Rect>,
    /// Several hosts' bounds (`frames`) read in this follow: each pane's hole where its window is, never ahead of it.
    frames_followed: bool,
    hole: Option<Rect>,
    holes: Vec<Rect>,
    pane_holes: Vec<PaneHole>,
    ground: Option<Rgba>,
    ground_hole: GroundHole,
    ground_holes: Vec<GroundHole>,
    // (Scratch, reused: a placing's list of holes, its cuts, the cut-outs' pieces and theirs.)
    list: Vec<(Rect, usize)>,
    cuts: Vec<(Rect, usize)>,
    // (The corners a hole cut by its window's caption buttons gives each of its pieces, by `list`'s and `cuts`' index;
    // None: the hole's own, `hole_radii`'s.)
    list_radii: Vec<Option<[f64; 4]>>,
    cut_radii: Vec<Option<[f64; 4]>>,
    cut_scratch: Vec<GroundHole>,
    rects: Vec<Rect>,
    pieces: Vec<Piece>,
    scratch: [Vec<Rect>; 2],
    /// The rects the last op said read (said.rs).
    said_rects: Vec<Rect>,
    /// Its layout pushes' numbers and the last one its page said it drew (drawn.rs).
    pub drawn: drawn::Drawn,
    /// A split's panes covered by their own loaders while its windows come (cover.rs); None: none.
    cover: Option<cover::Cover>,
}

impl Default for Page {
    fn default() -> Self {
        Page::new(LOADER_GRACE, "")
    }
}

impl Page {
    /// A page with the loader's grace (seconds; 0: none; a quick switch's is [`SWITCH_GRACE`]) and the start's loader
    /// label (its `starting` look).
    pub fn new(grace: f64, startup_label: &str) -> Page {
        Page {
            pointer: PagePointer::default(),
            front: Front::default(),
            grace,
            switch_grace: SWITCH_GRACE,
            startup_label: startup_label.to_owned(),
            layout: None,
            spare: PageLayout::default(),
            layout_ground: None,
            layout_under: None,
            hits: Vec::new(),
            capture_all: false,
            full_screen: false,
            hosts_windowed: false,
            band: None,
            pane_band: None,
            hosting: false,
            hosted: None,
            closed: None,
            slides_said: std::cell::Cell::new(true),
            field_keys: false,
            hosted_frame: None,
            hosted_corners: [0.0; 4],
            ground_said: Ground::None,
            hole_inside: false,
            hosted_buttons: None,
            buttons: Vec::new(),
            loading: None,
            loading_app: None,
            showing: None,
            showing_app: None,
            showing_pace: Pace::Usual,
            copy_slow: false,
            elsewhere: None,
            elsewhere_app: None,
            minimized: None,
            minimized_app: None,
            minimized_restorable: false,
            outside: None,
            outside_app: None,
            outside_why: None,
            failed: None,
            failed_app: None,
            failed_why: None,
            stuck: None,
            state: PageState::Empty,
            loader: None,
            loader_app: None,
            loader_restorable: false,
            loader_why: None,
            grace_until: None,
            page_rect: None,
            page_radius: 0.0,
            visible: Vec::new(),
            frames: Vec::new(),
            following: false,
            follow_frame: None,
            frames_followed: false,
            hole: None,
            holes: Vec::new(),
            pane_holes: Vec::new(),
            ground: None,
            ground_hole: GroundHole::default(),
            ground_holes: Vec::new(),
            list: Vec::new(),
            cuts: Vec::new(),
            list_radii: Vec::new(),
            cut_radii: Vec::new(),
            cut_scratch: Vec::new(),
            rects: Vec::new(),
            pieces: Vec::new(),
            scratch: [Vec::new(), Vec::new()],
            said_rects: Vec::new(),
            drawn: drawn::Drawn::default(),
            cover: None,
        }
    }

    /// The loader's grace and a quick switch's (each seconds, 0: none; negative: the core's own, [`LOADER_GRACE`] and
    /// [`SWITCH_GRACE`]), the start's label, and how it's kept in front (the mechanism asked for, the OS's raised and
    /// normal levels).
    pub fn configure(
        &mut self,
        grace: f64,
        switch_grace: f64,
        startup_label: &str,
        asked: Mechanism,
        raised: i64,
        normal: i64,
    ) {
        self.grace = if grace >= 0.0 { grace } else { LOADER_GRACE };
        self.switch_grace = if switch_grace >= 0.0 { switch_grace } else { SWITCH_GRACE };
        startup_label.clone_into(&mut self.startup_label);
        self.front = Front::new(asked, raised, normal);
    }

    // ---- what it holds (read by the caller) ----

    pub fn state(&self) -> PageState {
        self.state
    }
    pub fn loader(&self) -> Option<&str> {
        self.loader.as_deref()
    }
    pub fn loader_app(&self) -> Option<&str> {
        self.loader_app.as_deref()
    }
    pub fn loading(&self) -> Option<&str> {
        self.loading.as_deref()
    }
    pub fn showing(&self) -> Option<&str> {
        self.showing.as_deref()
    }
    pub fn stuck(&self) -> Option<&str> {
        self.stuck.as_deref()
    }
    pub fn hosting(&self) -> bool {
        self.hosting
    }
    pub fn hosted(&self) -> Option<i64> {
        self.hosted
    }
    pub fn hosted_frame(&self) -> Option<Rect> {
        self.hosted_frame
    }
    pub fn following(&self) -> bool {
        self.following
    }
    /// The hole: the hosted window's frame cut to the page area, whole (a window's caption buttons cut from it: its
    /// pieces are `holes()`).
    pub fn hole(&self) -> Option<Rect> {
        self.hole
    }
    pub fn holes(&self) -> &[Rect] {
        &self.holes
    }
    pub fn pane_holes(&self) -> &[PaneHole] {
        &self.pane_holes
    }
    pub fn ground(&self) -> Option<Rgba> {
        self.ground
    }
    pub fn ground_hole(&self) -> &GroundHole {
        &self.ground_hole
    }
    pub fn ground_holes(&self) -> &[GroundHole] {
        &self.ground_holes
    }

    /// Whether what's behind the one hosted window shows Margin's ground colour (`backdrop_ground`): its hole is short of
    /// the page area (a window-mode app's window, smaller and centred), so whatever its window leaves see-through inside
    /// its own bounds (its rounded corners, a margin some apps draw nothing in: VoiceOver Utility's, 2026-12-06) is the
    /// page's colour around it, not the plain grey behind a full-screen app's glass.
    pub fn backdrop_ground(&self) -> bool {
        self.hole_inside
    }

    /// The holes the last placing cut in the ground, as its page is told them (`{"type":"groundHoles","holes":[{"rect":
    /// [x, y, w, h], "radii":[tl, tr, br, bl]}, …]}`, in the content's points from its top left; `[]`: none, the ground
    /// whole): Margin's own page draws a space's background everywhere but there (ui/background.ts `holes`), so the
    /// page card's empty parts (around a window-mode app's window, an empty card) show the space's background, not a
    /// flat colour, and never over a hosted window.
    pub fn ground_holes_message(&self) -> String {
        let n = |v: f64| (v * 100.0).round() / 100.0;
        let item = |g: &GroundHole| {
            let r = cg::standard(&g.rect);
            let radii = if g.has_radii { g.radii } else { [0.0; 4] };
            format!(
                "{{\"rect\":[{},{},{},{}],\"radii\":[{},{},{},{}]}}",
                n(r.x),
                n(r.y),
                n(r.width),
                n(r.height),
                n(radii[0]),
                n(radii[1]),
                n(radii[2]),
                n(radii[3])
            )
        };
        let list: Vec<String> = match self.ground_said {
            Ground::None => Vec::new(),
            Ground::One => vec![item(&self.ground_hole)],
            Ground::Several => self.ground_holes.iter().map(item).collect(),
        };
        push::envelope("groundHoles", "holes", &format!("[{}]", list.join(",")))
    }
    pub fn layout(&self) -> Option<&PageLayout> {
        self.layout.as_ref()
    }
    pub fn page_rect(&self) -> Option<Rect> {
        self.page_rect
    }
    pub fn frame(&self, window: i64) -> Option<Rect> {
        self.frames.iter().find(|(w, _)| *w == window).map(|(_, r)| *r)
    }
    pub fn visible(&self) -> &[Shown] {
        &self.visible
    }
    pub fn grace_until(&self) -> Option<f64> {
        self.grace_until
    }
    /// Margin's start (`starting`): its loader says the start's words, not "Opening …".
    pub fn starting(&self) -> bool {
        self.state == PageState::Loading && self.loader.as_deref() == Some(self.startup_label.as_str())
    }

    // ---- what the page and the window say ----

    /// The page's layout report (`{ geometry }`'s object, its JSON as the page sent it): parsed (protocol.rs
    /// `PageLayout::from_geometry`) and kept; nothing kept if it isn't one.
    pub fn set_layout_bytes(&mut self, bytes: &[u8]) -> LayoutSaid {
        // (Read into the spare layout, its buffers reused: once both have grown, a drag's frame allocates nothing.)
        let mut next = std::mem::take(&mut self.spare);
        if !report::read_into(bytes, &mut next) {
            self.spare = next;
            return LayoutSaid::default();
        }
        self.set_layout(next)
    }

    /// A layout report kept: whether a split's panes changed (another split, or its panes' items or boxes; the first
    /// layout always).
    pub fn set_layout(&mut self, l: PageLayout) -> LayoutSaid {
        let panes_changed =
            self.layout.as_ref().is_none_or(|was| was.split != l.split || !same_panes(&was.panes, &l.panes));
        if self.layout.as_ref().is_none_or(|was| was.fills != l.fills) {
            self.layout_ground = fill::ground(&l.fills);
        }
        if self.layout.as_ref().is_none_or(|was| was.under != l.under) {
            self.layout_under = fill::color(&l.under);
        }
        // (The layout before kept as the spare, for the next report's buffers.)
        if let Some(was) = self.layout.replace(l) {
            self.spare = was;
        }
        LayoutSaid { taken: true, panes_changed }
    }

    /// What the theme draws over the page area that takes the pointer (`hits`, in the content), and whether it asked
    /// for the whole window.
    pub fn set_hits(&mut self, hits: &[Rect], capture_all: bool) {
        self.hits.clear();
        self.hits.extend_from_slice(hits);
        self.capture_all = capture_all;
    }

    pub fn set_full_screen(&mut self, on: bool) {
        self.full_screen = on;
    }

    // ---- the page area ----

    /// `updatePage`'s page area (the layout, the window's content or display changed): None, left as it is (a layout
    /// from before a resize; laid out as a split's half for a moment); else the page area and its radius, kept (as the
    /// window keeps it: the same rect and radius are no change).
    pub fn update_page(&mut self, content: Rect, display: Option<Rect>) -> Option<(Option<Rect>, f64)> {
        let next = {
            let Some(l) = &self.layout else { return Some(self.keep_page_rect(None, 0.0)) };
            if self.hosting && area::narrowed(self.full_screen, &content, display.as_ref()) {
                return None;
            }
            if self.hosting {
                // (The page area whole: the covered strip is taken from it where it's used, never kept in it.)
                (self.whole_placement(content, display).map(|p| p.page), l.radius)
            } else {
                if !area::measured_at(l.width, l.height, &content) {
                    return None;
                }
                (area::page_rect(area::insets(l), l.width, l.height, content), l.radius)
            }
        };
        Some(self.keep_page_rect(next.0, next.1))
    }

    // (MarginWindow `setPageRect`: a change only when the rect (CGRect's equality) or the radius differs.)
    fn keep_page_rect(&mut self, rect: Option<Rect>, radius: f64) -> (Option<Rect>, f64) {
        let same = match (self.page_rect, rect) {
            (None, None) => true,
            (Some(a), Some(b)) => cg::same(&a, &b),
            _ => false,
        };
        if !same || radius != self.page_radius {
            self.page_rect = rect;
            self.page_radius = radius;
        }
        (rect, radius)
    }

    /// Where the hosted window goes while hosting (area.rs `hosted_placement`): below the covered route's strip
    /// (`strip`).
    pub fn hosted_placement(&self, content: Rect, display: Option<Rect>) -> Option<Placement> {
        let strip = self.strip();
        self.whole_placement(content, display).map(|p| Placement { page: layout::below_strip(&p.page, strip), ..p })
    }

    /// Where the hosted window would go with no covered strip: the page area whole (what `page_rect` keeps).
    fn whole_placement(&self, content: Rect, display: Option<Rect>) -> Option<Placement> {
        if self.hosts_windowed && !self.full_screen {
            area::hosted_placement_as_it_is(self.hosting, self.layout.as_ref(), content)
        } else {
            area::hosted_placement(self.hosting, self.full_screen, self.layout.as_ref(), content, display)
        }
    }

    /// The covered route: the shown window's top band (page points; None: none, not covered), lying under Margin's
    /// window above the page area. Whether the strip changed (its page told, the window placed again, its hole cut).
    pub fn set_band(&mut self, band: Option<f64>) -> bool {
        let before = self.strip();
        self.band = band.filter(|b| b.is_finite() && *b > 0.0);
        self.strip() != before
    }

    /// The strip Margin's page draws at the page area's top while hosting a covered window: its band past the page
    /// area's top inset (host/layout.rs `covered_strip`); 0: none.
    pub fn strip(&self) -> f64 {
        match (self.band, &self.layout) {
            (Some(band), Some(l)) if self.hosting => layout::covered_strip(band, l.top),
            _ => 0.0,
        }
    }

    /// The covered route's band above a stacked pane: Chrome's and Edge's windows' top band (page points, rounded up to
    /// a whole point; None: none known), which the page draws between stacked panes (`hostBand`) for their band to lie
    /// in, under Margin's window. Whether it changed (its page then told).
    pub fn set_pane_band(&mut self, band: Option<f64>) -> bool {
        let band = band.filter(|b| b.is_finite() && *b > 0.0).map(f64::ceil);
        if band == self.pane_band {
            return false;
        }
        self.pane_band = band;
        true
    }

    /// The band its page draws above a stacked Chrome or Edge pane (`set_pane_band`); None: none.
    pub fn pane_band(&self) -> Option<f64> {
        self.pane_band
    }

    /// Its window hosts as it is, windowed or maximized (Windows): the page area from its windowed layout too.
    pub fn set_hosts_windowed(&mut self, on: bool) {
        self.hosts_windowed = on;
    }

    /// Where a browser's window made ready out of sight goes (area.rs `idle_placement`).
    pub fn idle_placement(&self, content: Rect) -> Option<Placement> {
        area::idle_placement(self.full_screen, self.layout.as_ref(), content)
    }

    /// A split's panes as its page laid them out, on the screen at whole points (`paneLayout`): hosting, a split with
    /// panes; its id and each pane, in the split's order, each with a point on the content (`area::held_on`).
    pub fn panes(&self, content: Rect) -> Option<(&str, impl Iterator<Item = (&str, Rect)> + '_)> {
        let l = self.layout.as_ref().filter(|_| self.hosting)?;
        let split = l.split.as_deref().filter(|_| !l.panes.is_empty())?;
        // (The covered route's strip drawn at the page area's top: a pane reaching into it starts below it, as the page
        // area's placement does; one lower down (stacked) as it is.)
        let below = self.page_rect.map(|p| p.y + self.strip()).filter(|_| self.strip() > 0.0);
        Some((
            split,
            l.panes.iter().map(move |p| {
                let r = area::pane_rect(&p.rect, &content);
                let r = match below {
                    Some(b) if r.y < b => layout::below_strip(&r, b - r.y),
                    _ => r,
                };
                (p.item.as_str(), area::held_on(&r, &content))
            }),
        ))
    }

    // ---- hosting ----

    /// `setHosting`: Some when it changed (with whether several hosts were visible, now none); off, what it hosted
    /// and its loaders forgotten.
    pub fn set_hosting(&mut self, on: bool) -> Option<bool> {
        if on == self.hosting {
            return None;
        }
        self.hosting = on;
        let mut had = false;
        if !on {
            self.hosted = None;
            self.closed = None;
            self.hosted_frame = None;
            had = !self.visible.is_empty();
            if had {
                self.visible.clear();
                self.frames.clear();
            }
            self.loading = None;
            self.showing = None;
            self.loading_app = None;
            self.showing_app = None;
            self.showing_pace = Pace::Usual;
            self.copy_slow = false;
            // (Nothing hosted: nothing of before to keep out of sight, no frame said.)
            if let Some(c) = self.cover.as_mut() {
                c.old.clear();
                c.frames.clear();
            }
        }
        Some(had)
    }

    /// `setLoading`: the engine's slow step (the app's name; None: over). False: nothing new (the same label, and
    /// with one the same app).
    pub fn set_loading(&mut self, label: Option<&str>, app: Option<&str>) -> bool {
        if label == self.loading.as_deref() && (label.is_none() || app == self.loading_app.as_deref()) {
            return false;
        }
        self.loading = label.map(str::to_owned);
        self.loading_app = label.and(app).map(str::to_owned);
        true
    }

    /// `setShowing`: an item being shown and not ready yet, and how long it's expected to take (`pace`: a quick switch
    /// has the switch grace, a slow one none). False: nothing new. The same item at another pace is new: its grace, if
    /// it's running, is over at the next settle. Another item, or none: the copy's slowness said for the one before
    /// goes.
    pub fn set_showing(&mut self, label: Option<&str>, app: Option<&str>, pace: Pace) -> bool {
        let pace = if label.is_some() { pace } else { Pace::Usual };
        if label == self.showing.as_deref() && (label.is_none() || app == self.showing_app.as_deref()) {
            if pace == self.showing_pace {
                return false;
            }
            self.showing_pace = pace;
            return true;
        }
        self.showing = label.map(str::to_owned);
        self.showing_app = label.and(app).map(str::to_owned);
        self.showing_pace = pace;
        self.copy_slow = false;
        true
    }

    /// `setCopySlow`: the browser's copy asked for the item being shown is slow (its link says so), or no longer.
    /// Only while an item is being shown. False: nothing new.
    pub fn set_copy_slow(&mut self, on: bool) -> bool {
        let on = on && self.showing.is_some();
        if on == self.copy_slow {
            return false;
        }
        self.copy_slow = on;
        true
    }

    /// The loader says the browser's copy is slow: loading the item being shown (not Margin's start), its copy slow, or
    /// not linked yet a while into its window's open.
    pub fn copy_slow(&self) -> bool {
        self.copy_slow && self.state == PageState::Loading && !self.starting()
    }

    /// `setElsewhere`'s card (its item in another Margin window, or parked; None: none). False: nothing new.
    pub fn set_elsewhere(&mut self, label: Option<&str>, app: Option<&str>) -> bool {
        if label == self.elsewhere.as_deref() && app == self.elsewhere_app.as_deref() {
            return false;
        }
        self.elsewhere = label.map(str::to_owned);
        self.elsewhere_app = label.and(app).map(str::to_owned);
        true
    }

    /// `setMinimized`'s card (its item's app has only minimized windows; None: none), and whether its window can be
    /// brought back. False: nothing new.
    pub fn set_minimized(&mut self, label: Option<&str>, app: Option<&str>, restorable: bool) -> bool {
        let restorable = label.is_some() && restorable;
        if label == self.minimized.as_deref()
            && app == self.minimized_app.as_deref()
            && restorable == self.minimized_restorable
        {
            return false;
        }
        self.minimized = label.map(str::to_owned);
        self.minimized_app = label.and(app).map(str::to_owned);
        self.minimized_restorable = restorable;
        true
    }

    /// `setOutside`'s card (its item's app is open outside Margin; None: none), and what the quit asked of it is waiting
    /// for (`quitting`, `asking`; None: not asked). False: nothing new.
    pub fn set_outside(&mut self, label: Option<&str>, app: Option<&str>, why: Option<&str>) -> bool {
        let why = label.and(why);
        if label == self.outside.as_deref() && app == self.outside_app.as_deref() && why == self.outside_why.as_deref()
        {
            return false;
        }
        self.outside = label.map(str::to_owned);
        self.outside_app = label.and(app).map(str::to_owned);
        self.outside_why = why.map(str::to_owned);
        true
    }

    /// `setFailed`'s card (its item couldn't be shown; None: none), and why (session/failed.rs). False: nothing new.
    pub fn set_failed(&mut self, label: Option<&str>, app: Option<&str>, why: Option<&str>) -> bool {
        let why = label.and(why);
        if label == self.failed.as_deref() && app == self.failed_app.as_deref() && why == self.failed_why.as_deref() {
            return false;
        }
        self.failed = label.map(str::to_owned);
        self.failed_app = label.and(app).map(str::to_owned);
        self.failed_why = why.map(str::to_owned);
        true
    }

    /// Why, on the outside or the failed card (a code the page has the words for); None: the card says none, or no such card.
    pub fn card_why(&self) -> Option<&str> {
        self.loader_why.as_deref()
    }

    /// The minimized card's window can be brought back (its click shown): only while the card is up.
    pub fn minimized_restorable(&self) -> bool {
        self.state == PageState::Minimized && self.minimized_restorable
    }

    /// `setStartupStuck`: what holds Margin's start up (None: nothing). False: nothing new.
    pub fn set_stuck(&mut self, why: Option<&str>) -> bool {
        if why == self.stuck.as_deref() {
            return false;
        }
        self.stuck = why.map(str::to_owned);
        true
    }

    /// `setHosted`: the hosted window shown in its page area.
    pub fn set_hosted(&mut self, number: Option<i64>) -> HostedSaid {
        if number == self.hosted {
            return if number.is_some() { HostedSaid::Moved } else { HostedSaid::Same };
        }
        self.hosted = number;
        if let Some(n) = number {
            self.closed = None;
            if let Some(c) = self.cover.as_mut() {
                c.said(n);
            }
        }
        HostedSaid::Changed
    }

    /// `hostedClosed`: a hosted window taken out of sight by its row's close (the engine's `Hide`, host/closing.rs),
    /// said before its window stops being the one hosted. From then nothing of it is seen: its hole closed at once (the
    /// ground over the page area, Margin's window above it everywhere else already), never kept by the grace as a
    /// switch's is ("the hole as it was": that keeps the window before until the next one is in front of it, and a
    /// closed window is never to be seen again), never one of several visible hosts' holes; until a window is said hosted
    /// (`set_hosted`, the same one too: taken back) or it is said visible again (`set_visible`). True: a hole of it may
    /// be open (the holes placed again).
    pub fn hosted_closed(&mut self, number: i64) -> bool {
        self.closed = Some(number);
        self.hole.is_some() || self.hosted == Some(number) || self.visible.iter().any(|v| v.window == number)
    }

    /// The window `hosted_closed` named, until another is hosted.
    pub fn closed(&self) -> Option<i64> {
        self.closed
    }

    /// Whether the page area may be placed past the window's edge (a theme's Library slides the page then, its width
    /// kept, rather than making room: `m-page-slides`): Margin's own page (nothing hosted, or nothing shown yet). Not a
    /// hosted window's, which can't pass it: made room for instead.
    pub fn page_slides(&self) -> bool {
        !self.hosting || self.hosted.is_none()
    }

    /// `page_slides` when it differs from what the page was last told (then told: said once). None: no change.
    pub fn slides_change(&self) -> Option<bool> {
        let now = self.page_slides();
        (now != self.slides_said.get()).then(|| {
            self.slides_said.set(now);
            now
        })
    }

    /// The hosted window's own corners (top-left, top-right, bottom-right, bottom-left), as the window server draws them:
    /// its hole is rounded with them where its corners are the window's own (a window-mode app's, smaller than the page
    /// area), so what's around the window's rounded corners is Margin's ground, not what's behind the window. None (or
    /// unread): square. Anything not a finite positive radius reads as square.
    pub fn set_hosted_corners(&mut self, corners: Option<[f64; 4]>) {
        self.hosted_corners = corners.map_or([0.0; 4], |c| c.map(|r| if r.is_finite() && r > 0.0 { r } else { 0.0 }));
    }

    /// The hosted window's bounds as the window server read them (None: unread, or nothing hosted).
    pub fn set_hosted_frame(&mut self, frame: Option<Rect>) {
        self.hosted_frame = frame;
        if let (Some(c), Some(n)) = (self.cover.as_mut(), self.hosted) {
            c.frame(n, frame);
        }
    }

    /// `setVisibleHosts`: every visible host's window while several are (none: one host). Whether anything but their
    /// rects changed (their windows, roles, places, focus).
    pub fn set_visible(&mut self, list: &[Shown]) -> bool {
        let shape =
            |a: &Shown, b: &Shown| a.window == b.window && a.role == b.role && a.z == b.z && a.focused == b.focused;
        let changed = list.len() != self.visible.len() || list.iter().zip(&self.visible).any(|(a, b)| !shape(a, b));
        // (The closed window said visible again: a reopen took it back, shown again.)
        if list.iter().any(|v| Some(v.window) == self.closed) {
            self.closed = None;
        }
        // (A panes cover: the windows said visible are the new layout's, in place; a frame kept of one no longer among
        // them is forgotten.)
        if let Some(c) = self.cover.as_mut() {
            for v in list {
                c.said(v.window);
            }
            if !list.is_empty() {
                c.frames.retain(|(w, _)| list.iter().any(|v| v.window == *w));
            }
        }
        self.visible.clear();
        self.visible.extend_from_slice(list);
        changed
    }

    /// `setHostedButtons`: the hosted window's own caption buttons (minimize, maximize, close) as the OS read them, in
    /// `set_hosted_frame`'s space; Margin covers them (`holes::cut_buttons`: taken out of the hole, the ground drawn
    /// over them). None: none read (no caption, the Mac's full screen, unread). Whether it changed.
    pub fn set_hosted_buttons(&mut self, rect: Option<Rect>) -> bool {
        let changed = rect != self.hosted_buttons;
        self.hosted_buttons = rect;
        changed
    }

    /// Several visible hosts: each window's caption buttons (`set_frames`' companion), by window.
    pub fn set_buttons(&mut self, buttons: impl IntoIterator<Item = (i64, Rect)>) {
        self.buttons.clear();
        self.buttons.extend(buttons);
    }

    /// The visible hosts' windows' bounds as the window server read them (`readVisible`: those it could read).
    /// Read in a follow (a split's divider dragged): each pane's hole is then its window's bounds in its pane's rect, as
    /// `set_follow_frame` keeps one window's (the real Mac, 2026-12-20: a split's holes moved with the page's frame, each
    /// window a tick behind them, so a growing pane showed what was under Margin's page and a shrinking one's window
    /// showed past its neighbour's edge: cuts between the panes as the divider moved; now the ground's colour, the
    /// theme's, a moment at a growing pane's edge).
    pub fn set_frames(&mut self, frames: impl IntoIterator<Item = (i64, Rect)>) {
        self.frames.clear();
        self.frames.extend(frames);
        self.frames_followed = self.following;
    }

    /// `followsPage`: the hosted window follows a drag live (the hole is the page area meanwhile, where its window is
    /// read to be: `set_follow_frame`). False: no change.
    pub fn set_following(&mut self, on: bool) -> bool {
        if on == self.following {
            return false;
        }
        self.following = on;
        self.follow_frame = None;
        self.frames_followed = false;
        true
    }

    /// The hosted window's bounds as the window server reads them in a follow, each time the holes are placed (None:
    /// unread): the hole is the page area where the window is, never ahead of it. The window takes each frame's rect a
    /// frame or more after the page draws it (a switch into Material: its page area 34 pt wider, Safari's window
    /// ~50 ms a step behind the card's edge, 2026-12-10); what was between the two was Margin's backdrop, dark. Now it's
    /// the ground, the theme's colour (and a space's background, the page told the hole). A platform that reads none
    /// keeps the page area. Forgotten as a follow begins or ends.
    pub fn set_follow_frame(&mut self, frame: Option<Rect>) {
        self.follow_frame = frame.filter(|_| self.following);
    }

    // ---- the page card's state ----

    fn target(&self) -> PageState {
        let ready = self.hosting && self.hosted.is_some() && self.loading.is_none() && self.showing.is_none();
        if !self.hosting {
            if self.elsewhere.is_some() {
                PageState::Elsewhere
            } else if self.minimized.is_some() {
                PageState::Minimized
            } else if self.outside.is_some() {
                PageState::Outside
            } else if self.failed.is_some() {
                PageState::Failed
            } else {
                PageState::Empty
            }
        } else if ready || self.cover.is_some() {
            // (A split's panes covered: each pane's own loader says it, never the page area's: cover.rs.)
            PageState::Shown
        } else {
            PageState::Loading
        }
    }

    /// `settlePage`: the grace's deadline dropped, then the state the page card should be in: into `loading` from
    /// neither `loading` nor `elsewhere`, for a show not known to be slow (and no slow step of the engine's), the grace
    /// begun (`now` + the grace: a quick switch's, else the loader's); else applied.
    pub fn settle(&mut self, now: f64) -> Settled {
        self.grace_until = None;
        let target = self.target();
        let grace = if self.showing_pace == Pace::Quick { self.switch_grace } else { self.grace };
        if target == PageState::Loading
            && self.state != PageState::Loading
            // (Its card stays as well until its item, there already, comes over it in one step: elsewhere.rs `focused`.)
            && (self.state != PageState::Elsewhere || self.elsewhere.is_some() && self.showing_pace == Pace::Quick)
            && self.state != PageState::Minimized
            && self.state != PageState::Outside
            && self.state != PageState::Failed
            && self.loading.is_none()
            && self.showing_pace != Pace::Slow
            && !self.copy_slow
            && grace > 0.0
        {
            self.grace_until = Some(now + grace);
            return Settled::Grace { hole_again: self.state == PageState::Shown };
        }
        Settled::Applied(self.apply(target))
    }

    /// `graceOver`: the grace is over (its deadline, or a test's own clock): the state applied.
    pub fn grace_over(&mut self) -> Applied {
        self.grace_until = None;
        let target = self.target();
        self.apply(target)
    }

    fn apply(&mut self, state: PageState) -> Applied {
        let (label, app) = match state {
            PageState::Loading if self.loading.is_some() => (self.loading.as_deref(), self.loading_app.as_deref()),
            PageState::Loading => (self.showing.as_deref(), self.showing_app.as_deref()),
            PageState::Elsewhere => (self.elsewhere.as_deref(), self.elsewhere_app.as_deref()),
            PageState::Minimized => (self.minimized.as_deref(), self.minimized_app.as_deref()),
            PageState::Outside => (self.outside.as_deref(), self.outside_app.as_deref()),
            PageState::Failed => (self.failed.as_deref(), self.failed_app.as_deref()),
            _ => (None, None),
        };
        let restorable = state == PageState::Minimized && self.minimized_restorable;
        let why = match state {
            PageState::Outside => self.outside_why.as_deref(),
            PageState::Failed => self.failed_why.as_deref(),
            _ => None,
        };
        let changed = state != self.state
            || label != self.loader.as_deref()
            || app != self.loader_app.as_deref()
            || restorable != self.loader_restorable
            || why != self.loader_why.as_deref();
        if changed {
            let (label, app, why) = (label.map(str::to_owned), app.map(str::to_owned), why.map(str::to_owned));
            self.loader = label;
            self.loader_app = app;
            self.loader_restorable = restorable;
            self.loader_why = why;
        }
        self.state = state;
        Applied { changed, shown: state == PageState::Shown }
    }

    // ---- the holes ----

    /// `placeHole` (one host) or `updateHoles` (several visible): the hole or holes, the ground around them and its
    /// colour, the pointer's slot and catch region, the pane click tap's holes. `content` the window's content (top
    /// left).
    pub fn place_hole(&mut self, content: Rect) -> HolePlaced {
        let placed = self.place_hole_now(content);
        self.ground_said = placed.ground;
        let page = self.page_rect.map(|p| layout::below_strip(&p, self.strip()));
        // (A split's panes covered, one window alone kept seen in its pane: as when it's alone there. A small app's surround
        // turned the space's colour for as long as the pane beside it loaded, 2026-12-28.)
        let alone = placed.ground == Ground::One || (self.cover.is_some() && self.ground_holes.len() == 1);
        self.hole_inside = alone
            && self.hole.zip(page).is_some_and(|(h, p)| {
                let (h, p) = (cg::standard(&h), cg::standard(&p));
                h.x > p.x + 1.0 || h.y > p.y + 1.0 || h.max_x() < p.max_x() - 1.0 || h.max_y() < p.max_y() - 1.0
            });
        placed
    }

    /// The pane of the split laid out that a window shown by itself is in. (Never one that still fills the page area, a
    /// new split just laid out under it: it reaches further past its pane than a window's own title bar, 33 points.)
    fn pane_of(&self, hole: &Rect, content: Rect) -> Option<Rect> {
        const PAST: f64 = 40.0;
        let (h, (_, mut panes)) = (cg::standard(hole), self.panes(content)?);
        panes.find_map(|(_, r)| {
            let p = cg::standard(&r);
            let past = (p.x - h.x).max(p.y - h.y).max(h.max_x() - p.max_x()).max(h.max_y() - p.max_y());
            (past <= PAST).then_some(r)
        })
    }

    fn place_hole_now(&mut self, content: Rect) -> HolePlaced {
        self.ground = if self.hosting { self.layout_ground } else { None };
        if self.cover.is_some() {
            return self.place_cover_holes(content);
        }
        // While an item opens (`loading`) the page draws its loader over the whole page area: the ground under it is the
        // loader's colour (the layout's `under`), so what shows before the page has drawn it (a frame or two after the
        // hole closed) is that colour, not the frame's (a theme's ink: the page area black as a swipe landed on a
        // space whose tab was still opening, 2026-12-09).
        if self.hosting && self.state == PageState::Loading {
            if let Some(under) = self.layout_under {
                self.ground = Some(under);
            }
        }
        if self.visible.len() > 1 {
            return self.place_holes(content);
        }
        self.pane_holes.clear();
        let mut next = None;
        if self.state == PageState::Shown {
            // (Below the covered route's strip: the strip is the page's.)
            let strip = self.strip();
            if let Some(page) = self.page_rect.map(|p| layout::below_strip(&p, strip)) {
                // (Between two windows in a switch, the grace running: the hole as it was. The new one is under it.
                // Never a closed one's: `hosted_closed`.)
                let bounds = if self.hosted.is_some() && self.hosted == self.closed {
                    None
                } else if self.hosted.is_some() {
                    Some(if self.following {
                        self.follow_frame.unwrap_or(page)
                    } else {
                        self.hosted_frame.unwrap_or(page)
                    })
                } else if self.grace_until.is_some() && self.closed.is_none() {
                    self.hole
                } else {
                    None
                };
                next = bounds.and_then(|b| Cg::intersection(&b, &page)).filter(|r| r.width >= 1.0 && r.height >= 1.0);
                // (Alone in a split whose other pane didn't open: its window reaches a few points past its pane, and
                // stood in the gap between the two.)
                if self.hosted.is_some() && !self.following {
                    next = next.map(|n| self.pane_of(&n, content).and_then(|p| Cg::intersection(&n, &p)).unwrap_or(n));
                }
            }
        }
        // The window's own caption buttons taken out of its hole (never while a drag is followed: the page area then):
        // the pieces as several holes, the notch the ground's.
        let buttons = self.hosted_buttons.filter(|_| self.hosted.is_some() && !self.following);
        if let (Some(hole), Some(b), Some(page)) = (next, buttons, self.page_rect) {
            let mut cut = std::mem::take(&mut self.ground_holes);
            holes::cut_buttons(&hole, Some(&b), &page, self.layout.as_ref().map_or(&[][..], |l| &l.radii), &mut cut);
            if cut.len() > 1 || cut.first().is_some_and(|g| !cg::same(&g.rect, &hole)) {
                let c = Cg::standard(&content);
                self.holes.clear();
                self.holes.extend(cut.iter().map(|g| g.rect));
                self.rects.clear();
                self.rects.extend(cut.iter().map(|g| g.rect));
                for g in cut.iter_mut() {
                    g.rect = Cg::offset(&g.rect, -c.min_x(), -c.min_y());
                }
                self.ground_holes = cut;
                self.hole = next;
                let insets = self.layout.as_ref().map(area::insets);
                let placed =
                    self.pointer.place(content, insets, &self.hits, self.capture_all, Holes::Several(&self.rects));
                return HolePlaced { ground: Ground::Several, fill: self.ground, placed };
            }
            self.ground_holes = cut;
        }
        let mut ground = Ground::None;
        if let (Some(next), Some(page)) = (next, self.page_rect) {
            let mut radii = holes::hole_radii(&next, &page, self.layout.as_ref().map_or(&[][..], |l| &l.radii));
            // (Its window's own rounded corners where the hole's are the window's: never while a drag is followed, the
            // page area then, nor a hole kept through a switch's grace.)
            if let Some(window) =
                self.hosted_frame.filter(|_| self.hosted.is_some() && !self.following && self.hosted != self.closed)
            {
                holes::window_corners(&mut radii, &next, &window, &self.hosted_corners);
            }
            let c = Cg::standard(&content);
            self.ground_hole = GroundHole { rect: Cg::offset(&next, -c.min_x(), -c.min_y()), radii, has_radii: true };
            ground = Ground::One;
        }
        self.hole = next;
        self.holes.clear();
        self.holes.extend(next);
        let insets = self.layout.as_ref().map(area::insets);
        let placed = self.pointer.place(content, insets, &self.hits, self.capture_all, Holes::One(next));
        HolePlaced { ground, fill: self.ground, placed }
    }

    fn place_holes(&mut self, content: Rect) -> HolePlaced {
        self.list.clear();
        self.list_radii.clear();
        self.cuts.clear();
        self.cut_radii.clear();
        let page = self.page_rect.filter(|_| self.state == PageState::Shown);
        if let Some(page) = page {
            for (i, v) in self.visible.iter().enumerate() {
                if Some(v.window) == self.closed {
                    continue;
                }
                // A platform which reports live bounds must confirm the window
                // before we let pixels or clicks through. A missing reading is
                // not evidence that the requested pane is covered.
                let bounds = if self.following && !self.frames_followed {
                    v.rect
                } else if let Some((_, bounds)) = self.frames.iter().find(|(w, _)| *w == v.window) {
                    *bounds
                } else if self.following && v.role != role::CARD {
                    continue;
                } else {
                    v.rect
                };
                // (A preview's card may lie over Margin's own page toolbar: cut to the window's content, not the page area.)
                let within = if v.role == role::CARD { content } else { page };
                let r = Cg::intersection(&bounds, &v.rect).and_then(|r| Cg::intersection(&r, &within));
                let Some(r) = r.filter(|r| r.width >= 1.0 && r.height >= 1.0) else { continue };
                // Its window's own caption buttons taken out (never while a drag is followed), each piece with the
                // corners `cut_buttons` gives it.
                let buttons = self.buttons.iter().find(|(w, _)| *w == v.window).map(|(_, b)| *b);
                match buttons.filter(|_| !self.following) {
                    Some(b) => {
                        let radii = self.layout.as_ref().map_or(&[][..], |l| &l.radii[..]);
                        holes::cut_buttons(&r, Some(&b), &page, radii, &mut self.cut_scratch);
                        for g in &self.cut_scratch {
                            self.list.push((g.rect, i));
                            self.list_radii.push(Some(g.radii));
                        }
                    }
                    None => {
                        self.list.push((r, i));
                        self.list_radii.push(None);
                    }
                }
            }
        }
        // (A card open: its whole page box cut out of the ground, whatever its window's frame reads and whatever is
        // under it, a split's gap or a toolbar's band: Margin's ground is never drawn across the card's page.)
        let card = |p: &Page, i: usize| p.visible[i].role == role::CARD;
        for k in 0..self.list.len() {
            let (r, i) = self.list[k];
            if !card(self, i) {
                self.cuts.push((r, i));
                self.cut_radii.push(self.list_radii[k]);
            }
        }
        if page.is_some() {
            for (i, v) in self.visible.iter().enumerate() {
                if v.role != role::CARD {
                    continue;
                }
                if let Some(r) = Cg::intersection(&v.rect, &content).filter(|r| r.width >= 1.0 && r.height >= 1.0) {
                    self.cuts.push((r, i));
                    self.cut_radii.push(None);
                }
            }
        }
        self.holes.clear();
        self.holes.extend(self.cuts.iter().map(|(r, _)| *r));
        let next = self.list.iter().find(|(_, i)| self.visible[*i].focused).or(self.list.last()).map(|(r, _)| *r);
        let mut ground = Ground::None;
        self.ground_holes.clear();
        if let (false, Some(page)) = (self.cuts.is_empty(), self.page_rect) {
            let c = Cg::standard(&content);
            self.rects.clear();
            self.rects.extend(self.cuts.iter().map(|(r, _)| Cg::offset(r, -c.min_x(), -c.min_y())));
            holes::ground_holes(&self.rects, &mut self.pieces, &mut self.scratch);
            let radii = self.layout.as_ref().map_or(&[][..], |l| &l.radii[..]);
            for p in &self.pieces {
                let mut whole = p.whole.then(|| {
                    self.cut_radii[p.from].unwrap_or_else(|| holes::hole_radii(&self.cuts[p.from].0, &page, radii))
                });
                // (A pane's corner under a preview's card: the card is open there too, and a speck of the ground stood on
                // its page.)
                if let Some(corners) = whole.as_mut() {
                    for (r, i) in &self.cuts {
                        if self.visible[*i].role == role::CARD {
                            holes::under(corners, &self.cuts[p.from].0, r);
                        }
                    }
                }
                self.ground_holes.push(GroundHole {
                    rect: p.rect,
                    radii: whole.unwrap_or_default(),
                    has_radii: whole.is_some(),
                });
            }
            ground = Ground::Several;
        }
        self.hole = next;
        // (A card open: its content only; the dimmed page around it Margin's.)
        let card_last = self.list.iter().rev().find(|(_, i)| card(self, *i)).copied();
        self.rects.clear();
        match card_last {
            Some((r, _)) => self.rects.push(r),
            None => self.rects.extend(self.list.iter().map(|(r, _)| *r)),
        }
        let insets = self.layout.as_ref().map(area::insets);
        let placed = self.pointer.place(content, insets, &self.hits, self.capture_all, Holes::Several(&self.rects));
        // (The same holes for the pane click tap, each with its window: a card's alone while one is open.)
        self.pane_holes.clear();
        if self.pointer.slot().is_some() {
            let one = card_last.map(|c| [c]);
            let list = one.as_ref().map_or(&self.list[..], |c| &c[..]);
            for (r, i) in list {
                let v = &self.visible[*i];
                self.pane_holes.push(PaneHole { rect: *r, window: v.window, card: v.role == role::CARD });
            }
        }
        HolePlaced { ground, fill: self.ground, placed }
    }

    // ---- in front ----

    /// The frontmost visible host's window (the focused one, else the last of the highest place; Swift's `max(by:)`
    /// keeps the first of several), else the hosted window: what this window is ordered above.
    fn front_target(&self) -> Option<i64> {
        let focused = self.visible.iter().find(|v| v.focused).map(|v| v.window);
        let top = self.visible.iter().fold(None::<&Shown>, |best, v| match best {
            Some(b) if !(b.z < v.z) => Some(b),
            _ => Some(v),
        });
        focused.or(top.map(|v| v.window)).or(self.hosted)
    }

    /// `keepFront` (the caller checked its window is open and on the current Space): the window's level `level` now.
    pub fn keep_front(&mut self, level: i64) -> KeepFront {
        let target = self.front_target();
        self.front.keep(self.full_screen, level, target)
    }
}

fn same_panes(a: &[PagePane], b: &[PagePane]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(a, b)| a.item == b.item && cg::same(&a.rect, &b.rect))
}

#[cfg(test)]
mod tests;
