// Margin's own windows (MarginWindow.swift; docs/MARGIN-APP.md phase 2): each
// one the overlay's page (OverlayPages: the same UI, its configuration and
// bridge) in a MarginWindow, fed from a MarginWindowSource instead of a
// browser's copy.
//
// - The page's hello says `host: 'app-window'` (ui/host-app.ts appWindow): it
//   draws the whole app, in the window's mode (windowed or full screen, pushed
//   as its `windows` list as it changes), never as a layer over a browser.
// - Its state is the source's `stateText()` (the State shape pages draw, as its text), pushed
//   again whenever the source says it changed; its requests (`send`) and what
//   only the app does (`perform`) go to the source, but for the window's own
//   full screen, done here.
// - Its `layout` (where `<m-page>` sits) and the window's frame make the page
//   area (MarginWindow.pageRect, top left, points), redone as the window moves,
//   resizes, enters or leaves full screen, and as the page measures again (the
//   sidebar shown or hidden, another theme). With nothing hosted, its page area
//   is the theme's launcher (ui/host-app.ts) and nothing of the window is see-through.
// - Its `chrome`: where the theme draws the window's buttons (the traffic
//   lights go there) and its drag regions.
// - Always in full screen (decided by Tirth, 2026-11-15, `alwaysFullScreen`, on for every Margin window:
//   windowed Margin waits until it's built properly, Stage Manager being his daily setup): opened
//   (by hand, again, ⌘N) it's shown only once it's in full screen (made see-through and taken to full screen before
//   it's ever ordered in, so Stage Manager never moves anything for it; then drawn: no windowed first frame); nothing of Margin's leaves full screen (no Enter/Exit Full Screen
//   item, ⌃⌘F and the page's own ask refused while it's full screen); if macOS takes it out anyway (the green button,
//   Mission Control), it goes straight back in, and the session hosts what it showed again (`onEnteredFullScreen`).
//   macOS takes the toggle only for a window of the active app that's on the current Space (opened by a script,
//   cooperative activation refusing it: seen 2026-11-16; opened while another app's full-screen Space was current, its
//   window on a Desktop macOS hadn't switched to yet: 2026-11-17, check10b/c: asked three times too early, refused,
//   then never again). So it's asked only once that holds (`tryFullScreen`): at each event that can make it so (Margin
//   active, its window key, main or on screen, the Space changed) and at a look of its own with a back-off (0.3 s
//   doubling to every 5 s: `FullScreenRetry`), until it's in, for as long as the window is open; meanwhile Margin and
//   its window are brought forward, so macOS shows the Space the window is on.
// - Hosting (HostedSession.swift; DECISIONS.md "Margin's window in front of what it hosts", 2026-11-17): the window
//   keeps its whole width in its own full-screen Space (never a tile, its size constraints never changed); its page
//   draws its own layout with the sidebar docked and no launcher in the page area (`pageHosted`, ui/host-app.ts), and
//   the page area from that layout is the hosted window's placement. The hosted window is a member of its Space UNDER
//   it: this window is in front of what it hosts at all times (`keepFront`: a window level one above normal, or, where
//   a full-screen window doesn't hold that, ordered right above the hosted window whenever that could have changed),
//   so the theme's frame, the page card's rounded corners, the palette, menus and notices are simply drawn over the
//   app. The page area is a hole while a hosted window is shown and ready (`pageState` `shown`): the page draws
//   nothing there, the panel's background is clear and its ground is drawn around the hosted window's bounds
//   (`ground`), and the pointer goes through to the app (`slot`, PassThrough.swift: decided on pointer moves only),
//   but for what the theme draws over the page area (`hits`). While an item is opened, made ready or placed again
//   (`loading`) the page card is opaque, with the theme's loader, and the pointer is Margin's: whatever the engine
//   does meanwhile is behind it. Nothing shown (`empty`): the launcher. A normal window another app opens in this
//   window's Space (a hosted app's Settings) is let in front until it's gone (`yield`).
// - Margin's UI never makes the hosted app inactive (Tirth, 2026-11-17: his recording, Messages flickering between its
//   active and inactive look at every use of the sidebar). Everything the theme draws is in `panel` (MarginPanel: a
//   non-activating panel, this window's child, at its level, exactly over it); this window is the base that owns the
//   full-screen Space and is kept in front, clear and, in full screen, ignoring the mouse. A press in the panel
//   leaves the hosted app the active app; once it's over the keys go back to that app (`afterPress`: a press in a
//   non-activating panel moves the keyboard to Margin without making it active, DECISIONS.md 2026-11-08). A field of
//   Margin's that wants the keys (the page's `focus`: the palette, a rename, an editor) makes the panel key without
//   making Margin active (`takeKeys`), the web view its first responder; when it lets go, the panel lets go of them and
//   the hosted app gets them back (`keysBack` → `onFieldClosed`). Margin is made active only where it must be (its
//   first entry into full screen, a press in its launcher with nothing hosted, a picker of its own), each time through
//   `activate` (said, and counted: `activations`).
//   While a hosted Safari tab loads, the theme's own loading bar on the page card's edge shows for that item
//   (`setLoadingTabs`).
// - The sidebar's edge dragged while hosting: the sidebar slides over the hosted window live (this window is in front,
//   nothing to lift); the session holds the page area's change until the drag is over, then places the hosted window
//   once, behind the loader. Its own size and constraints never change for it.
// - MarginWindows: every such window, the menu bar's actions (to the key one),
//   and the source's changes passed to each.

import AppKit
import ImageIO
import MarginCore
import WebKit
import UniformTypeIdentifiers

// A WebKit presentation acknowledges the layout that requested it. It cannot
// authorize a later position, or replay a frame after the gesture reverses.
struct LibraryPresentation {
    private var next = 0
    private var applied = 0
    private(set) var pending: (id: Int, body: JSONObject)?
    var ending = false

    mutating func queue(_ body: JSONObject) -> Int {
        next += 1
        pending = (next, body)
        return next
    }
    mutating func accept(_ id: Int) -> Bool {
        guard id > applied, id <= next else { return false }
        applied = id
        if id == next { pending = nil }
        return true
    }
    mutating func cancel() {
        applied = next
        pending = nil
        ending = false
    }
}

// Where Margin's windows get their spaces (the library's, LibraryWindowSource). `stateText()`: the whole state as
// its JSON text, in the shape pages draw (types/margin.d.ts State, as shared/stored.ts fromStorage gives it), pushed as
// it is; `spaceTheme(window:)`: the theme of the space that window shows (nil: none of its own); `spaceAppearance(window:)`:
// that space's own light or dark (its background's; nil: the system's); `perform`: a request
// of the UI's (its `send` type and payload, or a `perform` name and argument), the window's id in the payload as
// `windowId`, answered as the page's request is (`{ ok, result }` or `{ ok: false, error }`; nil: done,
// `{ ok: true, result: true }`); `onChange`: the state changed.
protocol MarginWindowSource: AnyObject {
    func stateText() -> String
    func spaceTheme(window: Int) -> String?
    func spaceAppearance(window: Int) -> SpaceAppearance?
    @discardableResult func perform(_ type: String, _ payload: JSONObject) -> JSONObject?
    var onChange: (() -> Void)? { get set }
}

// The panes are windows behind this transparent panel. AppKit samples them
// in place. Nothing here takes focus, moves another window or captures pixels.
final class SplitResizePreview {
    private final class Shade: NSView {
        override func hitTest(_ point: NSPoint) -> NSView? { nil }
    }

    let initial: [PagePane]
    private var shades: [NSView] = []
    private(set) var dragging = true

    init(ground: NSView, content: CGRect, panes: [PagePane], items: Set<String>) {
        initial = panes
        guard let panel = ground.superview else { return }
        for pane in panes where items.contains(pane.item) {
            let r = pane.rect.intersection(content)
            guard !r.isEmpty else { continue }
            // The layout is global, top left. The panel is local, bottom left.
            let shade = Shade(frame: CGRect(x: r.minX - content.minX, y: content.maxY - r.maxY,
                                            width: r.width, height: r.height))
            shade.setAccessibilityElement(false)
            if !NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency {
                let blur = NSVisualEffectView(frame: shade.bounds)
                blur.blendingMode = .behindWindow
                blur.material = .sidebar
                blur.alphaValue = 0.72
                blur.state = .active
                shade.addSubview(blur)
            }
            let dim = NSView(frame: shade.bounds)
            dim.wantsLayer = true
            dim.layer?.backgroundColor = NSColor.black.withAlphaComponent(0.13).cgColor
            shade.addSubview(dim)
            panel.addSubview(shade, positioned: .below, relativeTo: ground)
            shades.append(shade)
        }
    }

    func released() { dragging = false }

    func remove(animated: Bool = false) {
        dragging = false
        let views = shades
        shades = []
        guard !views.isEmpty else { return }
        if animated && !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
            NSAnimationContext.runAnimationGroup { context in
                context.duration = 0.12
                for v in views { v.animator().alphaValue = 0 }
            } completionHandler: {
                for v in views { v.removeFromSuperview() }
            }
        } else {
            for v in views { v.removeFromSuperview() }
        }
    }
}

final class MarginWindowController: NSObject, OverlayPageOwner, NSWindowDelegate, WKNavigationDelegate {
    struct Options {
        var singleSpace = false
        var harness = false
        var frame: CGRect? // top left; nil: centred on the main display (a test's: off every display)
        var pointerEvery: TimeInterval = 1.0 / 30 // the pointer handed to a page that wants it
        var showWithin: TimeInterval = 1.5 // shown by then even if its page hasn't said it's drawn
        var alwaysFullScreen = false // (MarginWindows sets it) shown only in full screen, never leaving it
        var hostsWindowed = false
        var fullScreenWithin: TimeInterval = 10 // shown as it is by then if full screen still hasn't come (never left invisible); still asked
        // A test's stand-in for macOS's answer to a full-screen ask: false, ignored; nil: in at once. And for whether
        // macOS would take one now (Margin active, its window on the current Space); nil: yes.
        var harnessEnters: (() -> Bool)?
        var harnessReady: (() -> Bool)?
        // An item not known to be slow keeps what's drawn this long before the loader shows, a quick switch (its host
        // open already) `switchGrace`; nil: the core's own (core/page/mod.rs LOADER_GRACE, SWITCH_GRACE).
        var loaderGrace: TimeInterval?
        var switchGrace: TimeInterval?
        // Closed while it hosts: held at most this long for the one shown to be parked first (`windowShouldClose`).
        var closeWait: TimeInterval = 1.5
        var front = FrontMechanism.level // how it's kept in front of what it hosts (MarginWindows reads `MarginFront`)
        // Hidden this long, its page is taken out of its window (`pageOut`); nil: never (a test's window, unless it asks;
        // MarginWindows gives Margin's own windows `MarginWindows.pageOutAfter`).
        var pageOutAfter: TimeInterval?
    }

    static let harnessFrame = CGRect(x: -20000, y: -20000, width: 1200, height: 800)

    let id: Int
    let window: MarginWindow
    let webView: OverlayWebView
    // Margin's UI (MarginPanel): the web view, the ground and the catch fill, over `window`, its child at its level.
    private let homePanel: MarginPanel
    // A windowed app's page (HostEngine `DesktopPage`): its window stays on its Desktop, drawn beneath this window's
    // Space, an opaque backing of Margin's under it there (WindowAppSurface.swift). The interface is this panel's own,
    // as for every other page: the document shows through its hole.
    private(set) var desktopBackings: WindowAppBackings?
    private var desktopHere: (() -> Bool)?
    private var desktopKeys: ((pid_t, Int) -> Bool)? // the keys to its app with no window ordered (HostEngine `keysInPlace`)
    var panel: MarginPanel { homePanel }

    func presentDesktopPage(_ p: HostEngine.DesktopPage, here: @escaping () -> Bool, spaces: @escaping (Int) -> [UInt64]?, front: @escaping () -> pid_t?,
                            keys: @escaping (pid_t, Int) -> Bool = { _, _ in false }) -> Bool {
        guard !isClosed, desktopBackings == nil, window.windowNumber == p.shell, isFullScreen else { return false }
        let backings = WindowAppBackings(documents: p.windows, desktop: p.desktop, placer: owner?.desktopPlacer, spaces: spaces, front: front, harness: options.harness)
        desktopHere = here
        desktopKeys = keys
        desktopBackings = backings
        syncBackings()
        return options.harness || backings.show()
    }

    // The page's documents changed, or its Desktop was shown beneath again: each backing under its document.
    func updateDesktopPage(_ p: HostEngine.DesktopPage) -> Bool {
        guard let backings = desktopBackings else { return false }
        backings.update(p.windows)
        syncBackings()
        if options.harness { return true }
        guard desktopHere?() == true else { backings.suspend(); return true }
        return backings.show()
    }

    // An app came to the front, or the current Space changed. Here: each backing under its document again (a
    // document raised goes over its backing, never under another window of its Desktop), and the engine told this
    // Space may have just been shown (macOS stops drawing the Desktop beneath at the end of a change of its own).
    // Elsewhere: nothing of Margin's left on the person's Desktop.
    func followDesktop(_ pid: pid_t?) {
        guard let backings = desktopBackings, !options.harness else { return }
        if desktopHere?() == true {
            backings.show()
            owner?.onSpaceShown?(window.windowNumber)
        } else {
            backings.suspend()
        }
    }

    // Its Desktop drawn beneath again after a Space change, or Margin the active app over it: the keys back to the app
    // shown, as for any page.
    func desktopShownAgain() {
        guard desktopBackings != nil, !isClosed else { return }
        lookBack(windowed: true)
    }

    var desktopBackingsReady: Bool {
        guard let backings = desktopBackings else { return false }
        return options.harness || backings.ready(under: panel.windowNumber)
    }

    private func syncBackings() {
        guard let backings = desktopBackings else { return }
        var frames: [Int: CGRect] = [:]
        for n in backings.documents.keys {
            if let frame = n == hosted ? hostedFrame ?? hostedBounds(n) : hostedBounds(n) { frames[n] = frame }
        }
        // (While its app sizes it, all it has been: nothing of the Desktop at an edge it has just left.)
        if let hosted, let frame = frames[hosted] {
            backed = owner?.windowSizesItself?(hosted) == true ? frame.union(backed ?? frame) : frame
            frames[hosted] = backed
        } else { backed = nil }
        backings.sync(frames: frames)
    }

    private var backed: CGRect?

    func dismissDesktopPage() {
        guard let backings = desktopBackings else { return }
        desktopHere = nil
        desktopKeys = nil
        desktopBackings = nil
        backings.close()
        if !isClosed {
            updateHole()
            pointerAgain()
        }
    }
    weak var owner: MarginWindows?
    private let pages: OverlayPages
    private let options: Options
    private let catcher = CatchView(frame: .zero)
    // The old theme's picture over its page while a switch draws another theme (ThemeCover.swift; its page's `cover`).
    private(set) lazy var cover = ThemeCover(say: { [weak self] text in
        guard let self else { return }
        Diagnostics.note("Margin's window \(self.id): \(text)")
    }, haptic: { [weak self] in
        // (An effect's tick on the trackpad: the cloth's pinch, a snap, glass cracking. None in the app's tests.)
        guard let self, !self.options.harness else { return }
        NSHapticFeedbackManager.defaultPerformer.perform(.generic, performanceTime: .now)
    })

    private(set) var isReady = false
    // Opened by ⌘N from this window (its id: the space it opens on, the core's window_space.rs); nil: none said.
    var openedFrom: Int?
    // Its palette opened once its page is drawn (a new window of ⌘N: `MarginWindows.openNew`).
    var opensPalette = false
    private(set) var isShown = false
    private var asked = false // its page asked for its hello: pushes reach it
    private var hasTabSelection = false
    private(set) var isFullScreen = false { didSet { core.setButtons(controls, fullScreen: isFullScreen); core.setFullScreen(isFullScreen) } }
    // Its page's layout, as the core keeps it (PageCore.swift: its report parsed there).
    var layout: PageLayout? { core.layout }
    private(set) var hits: [CGRect] = []
    private(set) var captureAll = false
    private(set) var controls: CGRect? { didSet { core.setButtons(controls, fullScreen: isFullScreen) } }
    // Its page in the core (PageCore.swift, margin-core's page::Page): the page card's state and the loader's grace, the
    // holes and the ground, in front of what it hosts, the page area, and its pointer (the slot, the catch region, the
    // way each pointer event goes). What's decided is the core's; here, the window's mechanism carrying it out.
    private let core: PageCore
    var ignoring: Bool { core.ignoring }
    // What its sidebar has behind the numbered keys (overlay.ts reportCounts): its spaces, and its rows ⌘1–9 reach
    // (favorites, pins, today's). Nil until its page says: then every numbered key is held (Shell.updateHostedKeys).
    private(set) var rowCounts: (spaces: Int, items: Int)?
    // A field of Margin's wants the keys (its page's `focus`: the palette, a rename, an editor, a menu or prompt open),
    // as the core keeps it (core/page/press.rs).
    var pageWantsKeyboard: Bool { core.fieldKeys }
    private var themeSent: String?
    // What was pushed into the page, the last 50 (the tests read it), and how many in all: a large push only as its
    // head (`pushedNote`).
    private(set) var pushed: [String] = []
    private(set) var pushes = 0
    // The source's requests from this window (the tests read it).
    private(set) var asks: [String] = []
    // Hosting another app's window in its page area (setHosting), and the display's full-screen area (top left).
    var hosting: Bool { core.read.hosting }
    private(set) var hostDisplay: CGRect?
    private var hostingLayoutSaid: String? // the last layout logged while hosting (numbers only)
    // The hosted window shown in the page area (the engine's host in this window's Space), this window in front of it.
    var hosted: Int? { let r = core.read; return r.has_hosted ? Int(r.hosted) : nil }
    // Its bounds by the window server (top left; nil: unread), read when it's shown or placed: the shell's private call
    // where it has one (MarginWindows `hostedBounds`), else CGWindowList. A test's stand-in reads its own.
    var hostedBounds: (Int) -> CGRect? = { MarginWindowController.serverBounds($0) }
    // Its own corners as the window server draws them (top-left, top-right, bottom-right, bottom-left; nil: unread,
    // square): the hole is rounded with them where its corners are the window's (the core's, page `set_hosted_corners`).
    // The shell's private call (PrivateCalls.swift `cornerRadii`); none in a test unless it gives its own.
    var hostedCorners: (Int) -> [CGFloat]? = { _ in nil }
    private var hostedFrame: CGRect? { let r = core.read; return r.has_frame ? CGRect(r.frame) : nil }
    // The preview card page as its page draws it (the theme's <m-preview-page>, top-left screen points), nil: none drawn.
    private(set) var cardRect: CGRect?
    // The engine's slow step (a first open, a placing again): the app's name; an item the session is showing that
    // isn't ready yet: its name. Either: the page card is `loading` (the second only after `loaderGrace`). Each with the
    // app whose icon the loader shows (a bundle id: the page looks it up in its list of installed apps), and whether the
    // show is known to take a while (the last item at launch: the loader at once). The core's.
    var loadingLabel: String? { core.text(.loading) }
    var showingLabel: String? { core.text(.showing) }
    // The page card's state as the page was told (`m-page-state` on the theme's root), and the loader's name.
    // `elsewhere`: not hosting, its item in another Margin window or parked (one window hosts at a time): its card, faded
    // ("… is in another window. Click to show it here."); focused, the item comes back here (HostedSession `focused`).
    enum PageState: String {
        case empty, loading, shown, elsewhere, minimized, outside
        init(code: UInt8) {
            switch code {
            case 1: self = .loading
            case 2: self = .shown
            case 3: self = .elsewhere
            case 4: self = .minimized
            case 5: self = .outside
            default: self = .empty
            }
        }
    }
    // One of Margin's own pages in the page area while nothing's hosted there (HostedSession: ItemTarget.margin), nil:
    // the launcher. The page draws it (ui/host-app.ts `marginPage`); hosting covers it as it covers the launcher.
    private(set) var marginPage: String?
    func setMarginPage(_ page: String?) {
        let page = SessionRules.call(["rule": "marginPage", "page": page ?? NSNull()])["page"] as? String
        guard page != marginPage else { return }
        marginPage = page
        Diagnostics.note("Margin's window \(id): \(page.map { "Margin's \($0) page" } ?? "no page of Margin's") in its page area")
        push(PageCore.marginPageMessage(page))
    }
    // A web item's page, as Safari showed it before it left for the other window (a data URL): the page draws it faded
    // under the card's words (`pagePicture`, sent apart from `pageState`: it's large). In memory only, never logged.
    private(set) var elsewherePicture: String?
    func setElsewhere(_ label: String?, app: String?, picture: String?) {
        let picture = label == nil ? nil : picture
        if picture != elsewherePicture {
            elsewherePicture = picture
            push(pagePictureJSON, kept: false)
        }
        guard core.setElsewhere(label, app: app) else { return }
        settlePage()
    }
    func setMinimized(_ label: String?, app: String?, restorable: Bool) {
        guard core.setMinimized(label, app: app, restorable: restorable) else { return }
        settlePage()
    }
    func setOutside(_ label: String?, app: String?) {
        guard core.setOutside(label, app: app) else { return }
        settlePage()
    }
    // Brought in front by the person's own open of an app it hosts (margin-core session/outside.rs `bring_forward`): the
    // window server's front process with this window its key one, as a click on it would make it (AppKit's own
    // activation is refused while another app is the active one, the person having acted elsewhere: seen 2026-11-28),
    // so macOS shows its Space; AppKit's as the fallback.
    func bringToFront() {
        let why = "an app it hosts opened by the person"
        guard !options.harness, !isClosed else { return }
        // (Opened on another Space, a Desktop: taken to Margin's, where its item is shown. Margin made the front app
        // alone leaves the display where it is: the real screen, 2026-12-07, from the Desktop.)
        if !window.isOnActiveSpace, owner?.showSpace(window.windowNumber) == true { Diagnostics.note("Margin's window \(id): its Space made the current one: \(why)") }
        if owner?.takeFront(window.windowNumber) == true {
            activations.append(why)
            if activations.count > 50 { activations.removeFirst(activations.count - 50) }
            Diagnostics.note("Margin's window \(id): Margin made the front app: \(why)")
        } else {
            window.makeKeyAndOrderFront(nil)
            activate(why + " (AppKit's activation: the window server's not taken)")
        }
    }
    private var pagePictureJSON: String {
        #"{"type":"pagePicture","data":"# + (elsewherePicture.flatMap { jsonString($0) } ?? "null") + "}"
    }
    var pageState: PageState { PageState(code: core.read.state) }
    var loaderLabel: String? { core.text(.loader) }
    var loaderApp: String? { core.text(.loaderApp) }
    private var graceTimer: Timer? // (the loader's grace: the core's deadline)
    private(set) var pageStates: [String] = [] // each state the page was told, in order, the last 200 (the tests read it)
    // Where the hosted window shows through (the window server's coordinates, top left): the hole. Nil: nothing does.
    var hole: CGRect? { let r = core.read; return r.has_hole ? CGRect(r.hole) : nil }
    // Where the pointer goes through to the hosted window (PassThrough.swift), made with the hole (updateHole); nil
    // while nothing shows through (the launcher, the loader: the pointer is Margin's everywhere).
    private(set) var slot: Slot?
    // The items loading as the page was last told (the UI's numbers), and a window of the engine's not shown yet (cover).
    private(set) var loadingTabs: [Int] = []
    var covering: Int? { let r = core.read; return r.has_covering ? Int(r.covering) : nil }
    // The ground's colour while hosting: the colour around the page card (the theme's frame), around the hosted window
    // and under the loader; nil: the window's own background (nothing hosted, a theme that says no colour). The core's,
    // as its last placing of the holes left it.
    var pageGround: NSColor? { let r = core.read; return r.has_ground ? NSColor(r.ground) : nil }
    let ground = WindowGroundView(frame: .zero)
    // In front of what it hosts (keepFront, frontRead): how, another app's window it lets in front, and what was done
    // (the tests read the counts). The window server's word on a window's level (the dev hook's line); a test's stand-in
    // answers its own. Whether its window is on the current Space, and the clock (a test's stand-ins for both).
    // (The core's: core/page/front.rs.)
    var mechanism: FrontMechanism { core.read.mechanism == 1 ? .order : .level }
    var yieldingTo: Int? { let r = core.read; return r.has_yielding ? Int(r.yielding) : nil }
    var levelSets: Int { Int(core.read.counts.level_sets) }
    var frontOrders: Int { Int(core.read.counts.front_orders) }
    var yieldOrders: Int { Int(core.read.counts.yield_orders) }
    var frontRestores: Int { Int(core.read.counts.front_restores) } // the poll found the hosted window above it: put right at once
    var levelProbes: Int { Int(core.read.counts.level_probes) } // kept in front by its order, the raised level tried again
    var levelBacks: Int { Int(core.read.counts.level_backs) } // ...and held: back to the raised level
    var serverLevel: (Int) -> Int? = { MarginWindowController.serverLayer($0) }
    lazy var onCurrentSpace: () -> Bool = { [weak self] in
        guard let self else { return false }
        return self.options.harness || self.window.isOnActiveSpace
    }
    var now: () -> Double = { Diagnostics.now() }
    // The keys (takeKeys, keysBack): whether Margin is the active app (a test's stand-in answers its own), each time
    // Margin was made the active app from here and why (the tests read it), each time the panel asked to be key and
    // let go (a test's panel is never made key), and each time the keys were given back to the hosted app.
    var appActive: () -> Bool = { MarginWindowController.isFrontApp() } // (Margin the front app: the workspace's word)
    private(set) var activations: [String] = []
    private(set) var keyAsks = 0
    private(set) var keyLets = 0
    private(set) var keysGivenBack = 0
    private(set) var hasKeys = false // the panel has the keys (asked to be key for a field of Margin's: nothing else)
    private(set) var panelAttached = 0 // times the panel was made this window's child (once, unless macOS lost it)
    private(set) var lastResorts = 0 // the panel not key a moment after it asked: Margin made frontmost instead
    private(set) var dividerPreview: SplitResizePreview?
    private var pageResizing = false // its page said a change of the sidebar's width began, and not yet that it's over
    // While a new window is unseen, its page can already draw for full screen. Only AppKit's
    // confirmation changes isFullScreen, the mouse, the host's placement and the window's level.
    private var enteringFirst: Bool
    // Asked into full screen before it was ever ordered in (`show`), and not seen on its way in yet: ordered in
    // see-through and asked as before only on evidence the ask wasn't taken (`unseenAskNotTaken`).
    private(set) var askedUnseen = false
    private(set) var backIntoFullScreen = 0
    private(set) var refusedExits = 0
    // Its asks for full screen (all of them, and those asked again: the tests read them), the retries' rule, whether
    // the first ask was made (shown), whether it's been on screen, and when AppKit last said it's on its way in.
    private(set) var fullScreenAsks = 0
    private(set) var fullScreenRetries = 0
    private(set) var fullScreenWaits = 0 // looks at which macOS wouldn't have taken it: not asked (the tests read it)
    private(set) var fullScreenForwards = 0 // times Margin and its window were brought forward meanwhile
    private(set) var forwardWays: [FullScreenRetry.Forward] = [] // ...and how, each time
    private var retry = FullScreenRetry()
    private var retryTimer: Timer?
    private var lastAskAt: Date?
    private var lastForwardAt: Date?
    private var waitingSaid: String?
    private var firstAsked = false
    private var willEnterAt: Date?

    init(id: Int, pages: OverlayPages, options: Options = Options()) {
        self.id = id
        self.pages = pages
        self.options = options
        // The ordinary off-display harness starts already in its simulated Space. Only tests
        // supplying a transition exercise the invisible slide (off-display WebKit can suspend draws).
        enteringFirst = options.alwaysFullScreen && (!options.harness || options.harnessEnters != nil)
        core = PageCore(pointerEvery: options.pointerEvery)
        core.setHostsWindowed(options.hostsWindowed)
        core.configure(grace: options.loaderGrace, switchGrace: options.switchGrace, startupLabel: HostedSession.startupLabel, order: options.front == .order,
                       raised: FrontMechanism.raised.rawValue, normal: NSWindow.Level.normal.rawValue)
        let frame = options.harness ? (options.frame ?? Self.harnessFrame) : (options.frame ?? Self.centred())
        window = MarginWindow(frame: frame, harness: options.harness, singleSpace: options.singleSpace)
        StartTrace.mark("its window being made")
        webView = pages.makeWebView(size: frame.size)
        StartTrace.mark("its web view made")
        homePanel = MarginPanel(frame: frame, harness: options.harness)
        super.init()
        // (The base draws nothing: an empty, clear content view. Everything drawn is in the panel.)
        let base = NSView(frame: NSRect(origin: .zero, size: frame.size))
        base.wantsLayer = true
        base.layer?.backgroundColor = .clear
        window.contentView = base
        panel.base = window
        panel.pressEnded = { [weak self] at, number in self?.pressEnded(at: at, number: number) }
        webView.takesEditKeys = { [weak self] in self.map { $0.hasKeys && $0.pageWantsKeyboard && !$0.appActive() } ?? false }
        // (A click makes the panel key only when the keys shouldn't stay with the app shown: the core's one rule.)
        webView.needsKeyForPress = { [weak self] in self.map { !$0.core.keysStay } ?? true }
        let content = NSView(frame: NSRect(origin: .zero, size: frame.size))
        content.wantsLayer = true
        content.layer?.backgroundColor = .clear
        catcher.frame = content.bounds
        catcher.autoresizingMask = [.width, .height]
        content.addSubview(catcher)
        ground.frame = content.bounds
        ground.autoresizingMask = [.width, .height]
        content.addSubview(ground)
        webView.frame = content.bounds
        webView.autoresizingMask = [.width, .height]
        content.addSubview(webView)
        panel.contentView = content
        window.locksFullScreen = options.alwaysFullScreen
        if enteringFirst {
            window.hideLaunchButtons()
            setAlpha(0)
        }
        window.delegate = self
        // Said, not left to the default (which passes the pointer through fully transparent pixels). The base takes
        // the mouse only windowed (its buttons, where the panel lets the pointer through: `pointerMoved`).
        window.ignoresMouseEvents = false
        window.acceptsMouseMovedEvents = true
        panel.ignoresMouseEvents = false
        webView.navigationDelegate = self
        pages.bridge.register(webView, self)
        // (Its panel's own visibility too: `visible`.)
        observePanel()
    }

    private func observePanel() {
        if let panelOcclusion { NotificationCenter.default.removeObserver(panelOcclusion) }
        if let panelMotion { NotificationCenter.default.removeObserver(panelMotion) }
        panelMotion = NotificationCenter.default.addObserver(forName: NSWindow.didMoveNotification, object: panel, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.alignGroupPanel() }
        }
        panelOcclusion = NotificationCenter.default.addObserver(forName: NSWindow.didChangeOcclusionStateNotification, object: panel, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, !self.isClosed else { return }
                self.visibilityChanged(self.visible() ? "its UI on screen" : "its UI hidden")
            }
        }
    }

    // 1200 × 800 at most, inside the main display's visible part.
    static func centred() -> CGRect {
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let size = CGSize(width: min(1200, visible.width - 40), height: min(800, visible.height - 40))
        let appKit = NSRect(x: visible.midX - size.width / 2, y: visible.midY - size.height / 2, width: size.width, height: size.height)
        return ScreenGeometry.appKitRect(appKit)
    }

    // The page, loaded; the window shown once it's drawn (or `showWithin` after, whichever is first).
    // A test's window is ordered in off every display at once (its page draws there: MarginWindow refuses
    // a display), never made key.
    func load() {
        if options.harness { window.orderBack(nil); attachPanel("its test window ordered in") }
        // (A test's window: full screen is its state only, at once, or as its stand-in answers.)
        if options.harness, options.alwaysFullScreen { firstAsked = true; tryFullScreen("its first ask") }
        pages.ready { [weak self] in
            StartTrace.mark("its page asked to load")
            self?.loadPage()
        }
        guard !options.harness else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + options.showWithin) { [weak self] in self?.show() }
    }

    func show() {
        pageIn("shown")
        guard !options.harness, !isClosed else { return }
        // Always full screen: shown only once it's there (`enterFirst`), and once its page is drawn at that size
        // (`revealIfDrawn`). Still not in after `fullScreenWithin`: shown as it is (said), and still asked until it's in.
        if options.alwaysFullScreen, !isFullScreen { return enterFirst("its page drawn, or its time to be shown") }
        // (In full screen, its page not drawn at its size yet: this show comes once it's shown, `reveal`.)
        if revealing {
            showAfterReveal = true
            return revealIfDrawn()
        }
        if !isShown { Diagnostics.note("Margin's window \(id) shown\(isReady ? "" : " (its page not drawn yet)")") }
        isShown = true
        setAlpha(1)
        window.makeKeyAndOrderFront(nil)
        attachPanel("shown")
        activate("shown (opened by hand, or again)")
        shownKeys()
        keepFront()
        placeButtons()
        // (Opened again over the app it shows: Margin is the active app now, and nothing else gives that app its keys back.
        // The real Mac, 2026-12-22: typing went nowhere until a click in it.)
        if desktopBackings != nil { activeOverDesktop() } else { lookBack(looks: Self.openedLooks) }
    }

    // Margin made the active app over a windowed app (its Dock icon): AppKit puts all of Margin's windows in front as it
    // does so, each backing over the window it belongs under, that app gone behind plain colour for as long as it stays
    // there. So they're out of sight from just before (`hideForActivation`), looked at again as AppKit says it's done,
    // before the workspace does (the real Mac, 2026-12-22: up to 1.3 s later), and the app shown gets its keys back,
    // which its backing waits for.
    func activeOverDesktop() {
        guard desktopBackings != nil, !options.harness, !isClosed else { return }
        followDesktop(ProcessInfo.processInfo.processIdentifier)
    }

    // Its first entry into full screen, see-through, once: asked as its page's script starts (its first hello), so
    // macOS's slide comes while the page draws (issue #32: the slide began about 1.4 s after the process started,
    // after the page had drawn; asked at its hello, about 0.45 s sooner, the page's own drawing then under the slide).
    // Or when it's drawn, or its time to be shown has come, if that's first.
    private func enterFirst(_ why: String) {
        guard enteringFirst, !options.harness, !isClosed, !isFullScreen, !firstAsked else { return }
        firstAsked = true
        Diagnostics.note("Margin's window \(id): into full screen before it's seen (\(why))")
        // Asked before it's ever ordered in: macOS makes its full-screen Space at once and the window zooms into it,
        // nothing of it on the Desktop first. Ordered in first (see-through), Margin's activation had Stage Manager
        // move the person's windows aside into its strip before the slide (Tirth, 2026-11-25). AppKit takes the ask
        // for a window never ordered in even before Margin is active (measured 2026-11-25, an app starting as an
        // agent made regular as Margin is: will-enter 11-25 ms after the ask, from the Desktop and over another
        // window; nothing moved by Stage Manager; Margin itself, recorded: the Desktop left as it was, the slide,
        // then its page). Not taken (macOS fails it, or it's not on its way in at the first look): ordered in
        // see-through and asked as before. (Asked as the window was made, its page not drawn yet, and shown as it
        // entered, its first frame at its new size showed plain white for 66-100 ms, 2026-11-25: so it's shown only
        // once its page is drawn at that size, `revealIfDrawn`.)
        askedUnseen = true
        activate("its first entry into full screen")
        lastAskAt = Date()
        enterFullScreen()
        StartTrace.mark("full screen asked")
        Diagnostics.note("Margin's window \(id): its first ask, before it's ordered in")
        lookAgain()
        DispatchQueue.main.asyncAfter(deadline: .now() + options.fullScreenWithin) { [weak self] in
            guard let self, !self.isClosed, !self.isFullScreen, self.enteringFirst else { return }
            Diagnostics.warn("Margin's window \(self.id): not in full screen within \(Int(self.options.fullScreenWithin)) s (\(self.fullScreenState)): shown as it is, and asked until it's in")
            self.unseenAskNotTaken("not in within \(Int(self.options.fullScreenWithin)) s") // (ordered in first, if it never was)
            self.showWindowedFallback()
        }
    }

    // A refused first entry can still be retried. The visible window needs its real mode and buttons meanwhile.
    func showWindowedFallback() {
        guard enteringFirst, !isFullScreen, !isClosed else { return }
        enteringFirst = false
        revealMark = nil
        push(#"{"type":"windows","list":"# + windowsJSON + "}")
        setAlpha(1)
        isShown = true
        placeButtons()
    }

    // Ask for the existing two-frame acknowledgement during the slide if the theme has measured
    // the full-screen layout at the actual new size. A windowed or stale frame never qualifies.
    private var revealing = false
    private var revealMark: UInt64?
    private var showAfterReveal = false

    private var atLaunchSize: Bool {
        guard let layout, layout.mode == "fullscreen", webView.window === panel,
              webView.bounds.size == window.frame.size, panel.frame.size == window.frame.size else { return false }
        return MarginWindowGeometry.measuredAt(layout, window.frame.size)
    }

    private func prepareFirstFrame() {
        guard enteringFirst, asked, !isClosed else { return }
        guard atLaunchSize else { revealMark = nil; return }
        guard revealMark == nil else { return }
        if !options.harness {
            guard window.styleMask.contains(.fullScreen), window.isVisible, let screen = window.screen,
                  MarginWindowGeometry.fullScreenArea(screen).size == window.frame.size else { return }
        }
        // WebKit can suspend animation frames in an unordered panel. Only join the already ordered
        // parent, still invisible, never order the base onto the desktop to start drawing.
        if panel.parent !== window { attachPanel("drawing its first full-screen frame") }
        guard panel.parent === window, panel.isVisible else { return }
        revealMark = probeFirstFrame()
    }

    private func probeFirstFrame() -> UInt64? {
        let before = core.drawnMark
        pushLayout(pageStateJSON)
        return core.drawnMark > before ? core.drawnMark : nil
    }

    // Shown only after entry and readiness. Without a matching early draw, use the same post-entry
    // probe as before. The showWithin deadline still bounds a stopped or slow page.
    private func revealIfDrawn() {
        guard revealing, !isClosed else { return }
        switch Self.revealStep(ready: isReady, asked: asked, mark: revealMark, drawnThrough: { core.drawnThrough($0) }) {
        case .wait:
            return
        case .probe:
            // (Not numbered: nothing to wait for, shown now.)
            revealMark = probeFirstFrame() ?? 0
            revealIfDrawn()
        case .show:
            reveal()
        }
    }
    enum RevealStep: Equatable { case wait, probe, show }
    // Wait for the page's hello and readiness, then its draw. A matching draw during the slide
    // suffices. With no usable probe, ask now (a mark of 0 means none was numbered).
    static func revealStep(ready: Bool, asked: Bool, mark: UInt64?, drawnThrough: (UInt64) -> Bool) -> RevealStep {
        guard ready, asked else { return .wait }
        guard let mark else { return .probe }
        return mark == 0 || drawnThrough(mark) ? .show : .wait
    }
    private func reveal() {
        guard revealing else { return }
        revealing = false
        revealMark = nil
        setAlpha(1)
        isShown = true
        StartTrace.done("its window shown, its page drawn at its full-screen size")
        Diagnostics.note("Margin's window \(id) shown, in full screen")
        if showAfterReveal {
            showAfterReveal = false
            show()
        }
    }

    // Its windows at one alpha (a child window doesn't take its parent's): the window, its panel and its backdrop (its
    // first entry into full screen showed the backdrop alone, plain grey, for 67 ms before the page: issue #32).
    private func setAlpha(_ a: CGFloat) {
        if window.alphaValue != a { window.alphaValue = a }
        if panel.alphaValue != a { panel.alphaValue = a }
        if let backdrop {
            let b = MarginBackdrop.alpha(below: backdropBelow, window: a) // (see-through until read below the apps)
            if backdrop.alphaValue != b { backdrop.alphaValue = b }
        }
        if a == 1 { window.restoreLaunchButtons() }
    }

    // The panel over this window, its child, at its frame and level (what AppKit keeps: in its Space, moving with it,
    // ordered right above it). Asked again after every full-screen change and Space change: made its child again if
    // it isn't any more, ordered in again if it's out, and, on screen while this window is on the current Space but
    // not itself, taken out and made its child again so it joins this window's Space (said: none of these is expected).
    func attachPanel(_ why: String) {
        restoreSplitInterface()
        defer { syncBackdrop(why) }
        // (Its page out while it was hidden, and it's visible now: back in, whatever told it. The occlusion change does too.)
        if pageOut, visible() { pageIn(why) }
        guard !isClosed, window.isVisible || options.harness else { return }
        if enteringFirst || revealing { setAlpha(0) }
        let frame = interfaceFrame
        if panel.frame != frame { panel.setFrame(frame, display: false) }
        if panel.level != window.level { panel.level = window.level }
        if panel.alphaValue != window.alphaValue { panel.alphaValue = window.alphaValue }
        if panel.parent !== window {
            window.addChildWindow(panel, ordered: .above)
            panelAttached += 1
            if panelAttached > 1 { Diagnostics.warn("Margin's window \(id): its panel wasn't its child any more (\(why)): made its child again") }
            return
        }
        if !panel.isVisible {
            panel.order(.above, relativeTo: window.windowNumber)
            return Diagnostics.warn("Margin's window \(id): its panel wasn't on screen (\(why)): ordered in again")
        }
        if !options.harness, isFullScreen, window.isOnActiveSpace, !panel.isOnActiveSpace {
            window.removeChildWindow(panel)
            panel.orderOut(nil)
            window.addChildWindow(panel, ordered: .above)
            Diagnostics.warn("Margin's window \(id): its panel wasn't in Margin's Space (\(why)): made its child again there")
        }
    }

    // Margin made the active app from here (only where it must be), said and counted. A test's never is.
    private func activate(_ why: String) {
        activations.append(why)
        if activations.count > 50 { activations.removeFirst(activations.count - 50) }
        Diagnostics.note("Margin's window \(id): Margin made the active app: \(why)")
        guard !options.harness else { return }
        NSApp.activate()
    }

    // ---- the ground behind what it hosts (MarginBackdrop) ----

    // Made the first time it's wanted (in full screen), kept for the window's life.
    private(set) var backdrop: MarginBackdrop?
    private(set) var backdropAttached = 0 // times made this window's child
    // Why it isn't used for the rest of this window's life: its layer read at or above a normal window's (it would cover
    // what Margin hosts) at `MarginBackdrop.offAfter` syncs in a row. Never expected; said once.
    private(set) var backdropOff: String?
    // Its last read below the apps since it was last put in: at its window's alpha; until then see-through (`setAlpha`).
    private(set) var backdropBelow = false
    // Reads at or above the apps in a row (each taken out until a later sync reads it below them).
    private(set) var backdropMisses = 0
    private var backdropCheck = 0

    // Out of Margin's Space and see-through: shown again only once a read says below the apps.
    private func takeOutBackdrop(_ b: MarginBackdrop) {
        backdropCheck &+= 1
        backdropBelow = false
        if b.alphaValue != 0 { b.alphaValue = 0 }
        if b.parent != nil { window.removeChildWindow(b) }
        if b.isVisible { b.orderOut(nil) }
    }

    // In full screen: behind everything in Margin's Space, at the window's frame, this window's child (in its Space);
    // out of full screen (or closing): out. Asked with the panel (attachPanel) and when its display changes. Put in
    // see-through and shown only once the window server's read of its layer says below the apps (MarginBackdrop.verdict).
    func syncBackdrop(_ why: String, retryUnread: Bool = true) {
        restoreSplitInterface()
        backdropCheck &+= 1
        guard backdropOff == nil else { return }
        guard !isClosed, isFullScreen, window.isVisible || options.harness else {
            if let b = backdrop { takeOutBackdrop(b) }
            return
        }
        let frame = MarginBackdrop.frame(window: interfaceFrame, screen: window.screen?.frame)
        let b = backdrop ?? MarginBackdrop(frame: frame)
        backdrop = b
        if b.frame != frame { b.setFrame(frame, display: false) }
        let alpha = MarginBackdrop.alpha(below: backdropBelow, window: window.alphaValue)
        if b.alphaValue != alpha { b.alphaValue = alpha } // (see-through with its window: `setAlpha`)
        if b.level != MarginBackdrop.level { b.level = MarginBackdrop.level }
        if b.parent !== window {
            let lost = b.isVisible // (taken out on purpose when this window left full screen or after a read: not on screen then)
            takeOutBackdrop(b)
            window.addChildWindow(b, ordered: .below)
            backdropAttached += 1
            if b.level != MarginBackdrop.level { b.level = MarginBackdrop.level }
            if lost { Diagnostics.warn("Margin's window \(id): its backdrop wasn't its child any more (\(why)): made its child again") }
        } else if !options.harness, window.isOnActiveSpace, !b.isOnActiveSpace {
            takeOutBackdrop(b)
            window.addChildWindow(b, ordered: .below)
            Diagnostics.warn("Margin's window \(id): its backdrop wasn't in Margin's Space (\(why)): made its child again there")
        }
        // When joining a window that has already been raised, the server can still report the parent's level even
        // though AppKit reports the requested one: reasserted once (serverLayer). Shown only on a read below the apps.
        let layer = b.serverLayer(read: serverLevel)
        switch MarginBackdrop.verdict(layer: layer, misses: backdropMisses) {
        case .below:
            backdropMisses = 0
            backdropBelow = true
            if b.alphaValue != window.alphaValue { b.alphaValue = window.alphaValue }
        case .unread: // (not on the window server: nothing on screen to cover; see-through until a read says below)
            backdropBelow = false
            if b.alphaValue != 0 { b.alphaValue = 0 }
            // A newly ordered transparent child may not be listed until
            // AppKit commits this frame. Recheck once, never poll at rest.
            guard retryUnread else { return }
            let check = backdropCheck
            let hz = max(1, window.screen?.maximumFramesPerSecond ?? 60)
            DispatchQueue.main.asyncAfter(deadline: .now() + 1 / Double(hz)) { [weak self, weak b] in
                guard let self, let b, self.backdropCheck == check, !self.isClosed, self.isFullScreen,
                      self.backdrop === b, b.parent === self.window else { return }
                self.syncBackdrop("its first frame", retryUnread: false)
            }
        case .out:
            backdropMisses += 1
            takeOutBackdrop(b)
            Diagnostics.note("Margin's window \(id): its backdrop read at layer \(layer ?? 0), not below the apps' (\(why)): taken out until a later look reads it below them (\(backdropMisses) in a row)")
        case .off:
            backdropMisses += 1
            takeOutBackdrop(b)
            backdropOff = "its layer \(layer ?? 0) (\(why))"
            Diagnostics.warn("Margin's window \(id): its backdrop read at layer \(layer ?? 0), not below the apps' (\(why)), \(backdropMisses) times in a row: taken out for good")
        }
    }

    private(set) var isClosed = false
    // Its page let go of (the window closing, or closed by close()).
    func teardown() {
        guard !isClosed else { return }
        clearDividerPreview()
        sidebarResizing(false)
        graceTimer?.invalidate()
        retryTimer?.invalidate()
        isClosed = true
        buttonCovers.removeAll()
        dismissDesktopPage()
        anchorRelease?.cancel()
        splitAnchor = nil // teardown orders both out even when independent
        hoverLink?.invalidate()
        hoverLink = nil
        barWatch?.invalidate()
        barWatch = nil
        pageOutTimer?.invalidate()
        pageOutTimer = nil
        cover.endNow()
        if pageLent { pageLent = false; webView.removeFromSuperview() }
        if let panelOcclusion { NotificationCenter.default.removeObserver(panelOcclusion) }
        panelOcclusion = nil
        if let panelMotion { NotificationCenter.default.removeObserver(panelMotion) }
        panelMotion = nil
        pages.bridge.unregister(webView)
        pages.forget(webView)
        webView.navigationDelegate = nil
        webView.stopLoading()
        window.delegate = nil
        if homePanel.parent != nil { window.removeChildWindow(homePanel) }
        homePanel.orderOut(nil)
        if let b = backdrop { takeOutBackdrop(b); b.orderOut(nil) }
    }

    func close() {
        teardown()
        panel.close()
        backdrop?.close()
        window.close()
    }

    // ---- the page area ----

    // The system can resize the transparent base along with a second full-screen tile.
    // The panel and page layout stay in display coordinates throughout that transition.
    private var interfaceFrame: CGRect {
        if let splitAnchor { return splitAnchor.frame }
        guard hosting || options.singleSpace, isFullScreen, usesDirectLayout, let screen = window.screen else { return window.frame }
        var frame = screen.frame
        frame.size.height -= screen.safeAreaInsets.top
        // The safe inset can drift by a point when the active Space changes on a notched display: the window's own
        // measurement kept, else the one hosting pinned, until the display or its resolution changes. The window's own
        // first: the panel, so its web view and the page's measure, follow this frame, and the page area is only had
        // when the page measured the content's size. Moved to the notched built-in display, the inset said 1074 while
        // the window was 1073 (the real Mac, 2026-12-17 18:05): the panel kept 1074 from before hosting, hosting then
        // pinned 1073, and every open found no page area.
        frame.size.height = MarginWindowGeometry.interfaceHeight(area: MarginWindowGeometry.content(of: frame),
                                                                 own: MarginWindowGeometry.content(of: window.frame),
                                                                 pinned: hostDisplay)
        return frame
    }
    private let supportsDirectLayout = HostDestination.hostsAppsHere
    private var usesDirectLayout: Bool {
        supportsDirectLayout && !options.harness && window.styleMask.contains(.fullScreen)
    }

    // The content's frame, top left.
    var contentFrame: CGRect { MarginWindowGeometry.content(of: interfaceFrame) }

    // The page area again (the layout, the window's frame or what's over the page changed), and the hole with it. (The
    // core's: none without a layout; left as it was while laid out as a split's half for a moment by a tile change in
    // its Space, and for a layout from before a resize; hosting, the hosted window's placement.)
    func updatePage() {
        defer { updateHole() }
        guard let next = core.update(content: contentFrame, display: displayFrame) else { return }
        window.setPageRect(next.rect, radius: next.radius)
    }
    // Its display's frame (top left), nil: none.
    private var displayFrame: CGRect? { window.screen.map { ScreenGeometry.appKitRect($0.frame) } }

    // ---- hosting another app's window in its page area (HostedSession.swift) ----

    // On: its page draws its own layout with the sidebar docked and no launcher in the page area (`pageHosted`), its
    // page area the hosted window's placement. Off: the theme's launcher there again. Its width and its size
    // constraints never change for it (the hosted window is a member of its Space under it, not a tile).
    func setHosting(_ on: Bool) {
        guard let hadVisible = core.setHosting(on) else { return }
        if !on { clearDividerPreview(); restoreSplitInterface() }
        if on {
            let display = window.screen.map { MarginWindowGeometry.fullScreenArea($0) }
            let actual = MarginWindowGeometry.content(of: window.frame)
            if usesDirectLayout, isFullScreen, let display, actual.width == display.width,
               actual.maxY == display.maxY, abs(actual.height - display.height) <= 1 {
                hostDisplay = actual
            } else {
                hostDisplay = display ?? contentFrame
            }
            Diagnostics.note("Margin's window \(id): hosting in its page area\(hostDisplay.map { " (the display's full-screen area \(Int($0.width))×\(Int($0.height)))" } ?? "")")
            fitPanel("hosting")
        } else {
            // (What it hosted and its loaders forgotten by the core.)
            sayHostedFrame()
            if hadVisible { visibleHosts = []; sayHostedFrames() }
            setPageMinimum(nil)
            hostDisplay = nil
            fitPanel("hosting nothing")
            Diagnostics.note("Margin's window \(id): hosting nothing: its launcher in the page area again")
        }
        pushLayout(PageCore.pushMessage(.pageHosted, on: on))
        saySlides()
        updatePage()
        settlePage()
    }

    // The hosted window in a tile of Margin's Space or not (the engine's word, said with each window it hosts): whether
    // the page area may pass the window's edge follows (the core's `page_slides`), told to the page when it changes.
    func setHostedTile(_ on: Bool) {
        core.setHostedTile(on)
        saySlides()
    }
    // (`pageSlides`: the theme's `m-page-slides`, ui/host-app.ts: its Library slides the page past the window's edge,
    // or makes room. Said only when it changed since the page was told: the hello says it first.)
    private func saySlides() {
        guard let on = core.slidesChange() else { return }
        pushLayout(PageCore.pushMessage(.pageSlides, on: on))
    }

    // A host's first open, or its placing again (the app's name; nil: over): the page card opaque with the loader at
    // once (`loading`), and the theme's loading bar for the item it's opened for (setLoadingTabs).
    func setLoading(_ label: String?, app: String?) {
        guard core.setLoading(label, app: app) else { return }
        Diagnostics.note("Margin's window \(id): \(label == nil ? "loading done" : "loading an app in the page area")")
        if label == nil { readHosted() }
        settlePage()
        // (A first open: the engine moves the window shown before out of Margin's Space right after saying this, in the
        // same turn, and the window server moves it at once, while this window's own changes wait for the turn's end.
        // So the page area's cover is drawn and committed now: no frame shows that window gone through a hole still open
        // (the backdrop's grey there for a frame as a switch began, 2026-12-09).)
        if label != nil, hole == nil {
            panel.displayIfNeeded()
            CATransaction.flush()
            coverCommits += 1
        }
    }
    // (How many times the page area's cover was committed at once for an open: the tests' count.)
    private(set) var coverCommits = 0

    // The cover (no hole) on the screen, not only committed: two of the display's frames after the commit (the one it's
    // drawn into, the one that shows it), at most `coverFramesCap`. At once with a hole, in the harness (no screen) or
    // while the window isn't seen (no frames come then: nothing to show).
    static let coverFramesCap: TimeInterval = 0.1
    func coverOnScreen() async {
        guard hole == nil, !options.harness, panel.occlusionState.contains(.visible), let view = panel.contentView else { return }
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            FrameWait.after(2, in: view, cap: Self.coverFramesCap) { done.resume() }
        }
    }

    // An item being shown by the session and not ready yet (its name; nil: it is, or it failed), at the pace the session
    // says (the core's page decides the grace from it): usual, what's drawn stays for the loader's grace and the loader
    // comes only if it isn't ready by then; quick (a switch to an item whose host is open), the switch grace; slow
    // (known to take a while: the item the window showed last, at launch), the loader at once, from the page's first
    // frame (its hello has it).
    func setShowing(_ label: String?, app: String?, pace: ShowPace) {
        guard core.setShowing(label, app: app, pace: pace) else { return }
        if label == nil { readHosted() }
        settlePage()
    }

    // The items loading (the UI's numbers for them): the page's `loading`, as a browser copy's push says it over a
    // browser (host-app.ts receive): the bar on the page card's edge for the one in front, each one's row.
    func setLoadingTabs(_ numbers: [Int]) {
        guard numbers != loadingTabs else { return }
        loadingTabs = numbers
        push(#"{"type":"push","msg":{"type":"loading","tabIds":"# + (jsonString(numbers) ?? "[]") + "}}")
    }

    // The hosted window shown in the page area (the engine's host now in Margin's Space), nil: none.
    func setHosted(_ number: Int?) {
        // (Said again for the window it has: it was moved back where it belongs, HostEngine `bringBack`: its bounds again.)
        switch core.setHosted(number) {
        case .same: return
        case .moved: return hostedMoved()
        case .changed: break
        }
        backed = nil
        toolHandoff = nil
        Diagnostics.note("Margin's window \(id): \(number.map { "in front of the hosted window \($0)" } ?? "no hosted window under it")")
        saySlides()
        readHosted()
        settlePage()
    }

    // A hosted window its row's close took out of sight (HostEngine's `Hide`, said before it stops being the one hosted):
    // its hole closed at once, never kept by the grace as a switch's is, never one of several holes, until a window is
    // hosted again (the core's: page `hosted_closed`). Margin's window is above it everywhere else already: nothing of
    // it is seen from here, whatever the page draws meanwhile (the next layout's boxes, see-through) and however long
    // the next item's show takes.
    func closeHole(of number: Int) {
        guard core.hostedClosed(number) else { return }
        Diagnostics.note("Margin's window \(id): the hosted window \(number) closed: its hole closed at once")
        updateHole()
    }

    // A split's panes covered by their own loaders while its windows come (the session's, margin-core session/screen.rs
    // `PickHold::Panes`; its page core's page/cover.rs): the page card shown (the split drawn, never the page area's one
    // loader), no window of the layout before seen, each pane's window let through within its pane once it's said, and
    // its page told the panes still loading only after their holes are placed (`sayPanesCover`). `json`: the session's
    // list (`[]`: over).
    func setPanesCover(_ json: String) {
        guard core.setPanesCover(json) else { return }
        Diagnostics.note("Margin's window \(id): \(json == "[]" ? "the split's panes no longer covered" : "the split's panes covered by their own loaders")")
        // (Its page told the panes' loaders before the card's state: never a frame of the split with empty panes.)
        sayPanesCover()
        settlePage()
        updateHole()
    }
    // The panes still loading, said to the page when they change, after the holes (`updateHole`): a pane's loader goes
    // only once its window's hole is open under it.
    private var panesCoverSent = #"{"type":"panesCover","panes":[]}"#
    private func sayPanesCover() {
        let json = core.panesCoverMessage
        guard json != panesCoverSent else { return }
        panesCoverSent = json
        pushLayout(json)
    }

    // The hosted window was placed again where it is (a window-mode app moved, one kept at the frame it had): its
    // bounds read again, the hole and the pointer's slot with them.
    func hostedMoved() {
        readHosted()
        if !visibleHosts.isEmpty { readVisible() }
        updateHole()
        // (One its app is sizing: on the screen with that step, never at the end of the turn, a frame after it.)
        if let hosted, owner?.windowSizesItself?(hosted) == true { CATransaction.flush() }
    }

    // ---- several visible hosts (docs/PEEK-SPLIT.md §1: the preview card, a split's panes) ----

    // Every visible host's window while more than one is (HostEngine `hostedWindows`), back to front, each at its rect;
    // empty: one host, `hosted` alone, as before.
    private(set) var visibleHosts: [HostShownWindow] = []
    // (Their bounds by the window server, read as they're told or moved: the core's, `readVisible`.)
    // The holes: each visible host's frame inside its rect, once it's in place (one host: `hole` alone). The core's.
    var holes: [CGRect] { core.holes }
    // A card open: the press's place each time one landed on the page area outside the card's content (the dimmed page
    // around it, caught: preview closes the card then, §2).
    private(set) var caughtPresses: [CGPoint] = []
    private(set) var tapClaimedPresses = 0 // presses in a pane the pane click tap focused for (the monitor's path left them)
    var catchRegion: CatchRegion { catcher.region } // (what the catch fill fills now: the tests read it)
    func setVisibleHosts(_ list: [HostShownWindow]) {
        // Read the actual windows for an accepted step. A pointer event alone
        // must never sample the group midway through a transfer.
        let changed = core.setVisible(list)
        visibleHosts = list
        if changed || !followingPage { restoreSplitInterface() }
        readVisible()
        if changed { Diagnostics.note("Margin's window \(id): \(list.isEmpty ? "one hosted window again" : "\(list.count) hosted windows visible (\(list.map { "\($0.window) \($0.role.rawValue)\($0.focused ? " focused" : "")" }.joined(separator: ", ")))")") }
        if !followingPage { sayHostedFrames() }
        updateHole()
        if changed { keepFront() }
    }

    // ---- a split's panes (docs/PEEK-SPLIT.md §4) ----

    // The split its page lays out now, each pane's box on the screen (top left, whole points, each edge rounded on its
    // own: a window is placed at whole points, and the gap stays the gap), in the split's order; nil: none, or not
    // hosting (the launcher's page area never has one). The core's.
    var paneLayout: (split: String, panes: [PagePane])? { core.panes(content: contentFrame) }
    // Each pane's window's own minimum (its item's id: width, height; the engine's, as learnt): its page lays no pane
    // below it and its divider stops there. Said when it changes, and in each hello.
    private(set) var paneMinimums: [String: CGSize] = [:]
    func setPaneMinimums(_ minimums: [String: CGSize]) { sayPaneMinimums(minimums, floors: paneFloors) }
    // Each pane's floor (docs/PEEK-SPLIT.md §4c: a window-mode window's own size, its item's id): its page never lays
    // that pane out below it and its divider stops there (behaviors/split.ts). Said with the minimums (`[w,h,1]`).
    private(set) var paneFloors: [String: CGSize] = [:]
    func setPaneFloors(_ floors: [String: CGSize]) { sayPaneMinimums(paneMinimums, floors: floors) }
    private func sayPaneMinimums(_ minimums: [String: CGSize], floors: [String: CGSize]) {
        let (m, f, text) = Self.paneMinimums(minimums, floors: floors)
        guard m != paneMinimums || f != paneFloors else { return }
        paneMinimums = m
        paneFloors = f
        paneMinimumsJSON = text
        pushLayout(#"{"type":"paneMin","items":"# + text + "}")
    }
    // A split's pane whose window is opening beside the panes shown (HostedSession `paneLoadingStep`): its page draws a
    // loader over that pane's box only (behaviors/split.ts), the others shown. Said when it changes, and in each hello.
    private(set) var paneLoading: (item: String, label: String, app: String?)?
    func setPaneLoading(_ item: String?, label: String?, app: String?) {
        let next = item.map { (item: $0, label: label ?? "", app: app) }
        guard next?.item != paneLoading?.item || next?.label != paneLoading?.label || next?.app != paneLoading?.app else { return }
        paneLoading = next
        pushLayout(#"{"type":"paneLoading","pane":"# + paneLoadingJSON + "}")
    }
    var paneLoadingJSON: String {
        guard let p = paneLoading, let item = jsonString(p.item), let label = jsonString(p.label) else { return "null" }
        return #"{"item":"# + item + #","label":"# + label + #","bundleId":"# + (p.app.flatMap { jsonString($0) } ?? "null") + "}"
    }
    private(set) var paneMinimumsJSON = "{}"
    // A split's panes kept in it whose window didn't open (their items): its page draws that in their boxes, with a
    // way to try again (behaviors/split.ts). Said when it changes, and in each hello.
    private(set) var panesUnopened: [String] = []
    func setPanesUnopened(_ items: [String]) {
        guard items != panesUnopened else { return }
        panesUnopened = items
        pushLayout(#"{"type":"paneUnopened","items":"# + panesUnopenedJSON + "}")
    }
    var panesUnopenedJSON: String { "[" + panesUnopened.compactMap { jsonString($0) }.joined(separator: ",") + "]" }
    // Margin's covers over what Safari draws over its items' windows (margin-core host/chrome.rs), by item: its page
    // draws them over each item's box (behaviors/chrome.ts). Said whole when one changes, and again once its page is
    // drawn (a page loaded again).
    private(set) var chromeCovers: [String: String] = [:]
    func setChrome(item: String, _ json: String?) {
        guard chromeCovers[item] != json else { return }
        chromeCovers[item] = json
        push(chromeJSON)
        let lift = chromeCovers.values.contains { v in
            ((try? JSONSerialization.jsonObject(with: Data(v.utf8))) as? [String: Any])?["lift"] as? Bool == true
        }
        setLifted(lift)
    }
    // The keys an app reads as it starts held as Margin is to start it (HostedSession `keysHeld`): its page's loader says
    // to let go of them (behaviors/keys.ts). Said when it changes, and again once its page is drawn.
    private(set) var keysHeld: (keys: [String], app: String?)?
    func setKeysHeld(_ keys: [String]?, app: String?) {
        let next = keys.map { (keys: $0, app: app) }
        guard next?.keys != keysHeld?.keys || next?.app != keysHeld?.app else { return }
        keysHeld = next
        push(keysHeldJSON)
    }
    var keysHeldJSON: String {
        guard let k = keysHeld else { return #"{"type":"keysHeld","held":null}"# }
        let keys = "[" + k.keys.compactMap { jsonString($0) }.joined(separator: ",") + "]"
        return #"{"type":"keysHeld","held":{"keys":"# + keys + #","app":"# + (k.app.flatMap { jsonString($0) } ?? "null") + "}}"
    }
    // Lifted above Safari's own window while a cover says so (margin-core host/chrome.rs `lift`: a sheet raises Safari's
    // window, its toolbar and the sheet to the modal panels' level, the leave-page question's window is there too): one
    // level above them, its front kept by nothing else meanwhile (`frontRead` waits), its level before given back after.
    private var levelBeforeLift: NSWindow.Level?
    private func setLifted(_ on: Bool) {
        if on, levelBeforeLift == nil {
            levelBeforeLift = window.level
            setLevel(NSWindow.Level(rawValue: NSWindow.Level.modalPanel.rawValue + 1))
            Diagnostics.note("Margin's window \(id): lifted over Safari's raised window (a sheet or its leave-page question) at level \(window.level.rawValue)")
        } else if !on, let before = levelBeforeLift {
            levelBeforeLift = nil
            setLevel(before)
            Diagnostics.note("Margin's window \(id): back at its own level (\(before.rawValue))")
        }
    }
    var chromeJSON: String {
        let items = chromeCovers.keys.sorted().compactMap { k -> String? in
            guard let key = jsonString(k), let v = chromeCovers[k] else { return nil }
            return key + ":" + v
        }
        return #"{"type":"hostChrome","items":{"# + items.joined(separator: ",") + "}}"
    }
    // A window's known minimums rounded up to whole points, and as its page reads them (the core's, core/page/push.rs).
    static func paneMinimums(_ minimums: [String: CGSize], floors: [String: CGSize]) -> (rounded: [String: CGSize], floors: [String: CGSize], json: String) {
        let sizes = { (m: [String: CGSize]) in m.mapValues { [Double($0.width), Double($0.height)] } }
        let out = SessionRules.call(["rule": "minimums", "minimums": sizes(minimums), "floors": sizes(floors)])
        let read = { (key: String) in (out[key] as? [String: [NSNumber]] ?? [:]).compactMapValues { v -> CGSize? in
            v.count == 2 ? CGSize(width: v[0].doubleValue, height: v[1].doubleValue) : nil
        } }
        return (read("rounded"), read("floors"), out["json"] as? String ?? "{}")
    }
    static func minimums(_ minimums: [String: CGSize]) -> (rounded: [String: CGSize], json: String) {
        let out = SessionRules.call(["rule": "minimums", "minimums": minimums.mapValues { [Double($0.width), Double($0.height)] }])
        let rounded = (out["rounded"] as? [String: [NSNumber]] ?? [:]).compactMapValues { v -> CGSize? in
            v.count == 2 ? CGSize(width: v[0].doubleValue, height: v[1].doubleValue) : nil
        }
        return (rounded, out["json"] as? String ?? "{}")
    }
    // Every app's windows' known minimum (its bundle id; `web`: the web pages Safari hosts), told to the page whether a
    // window of it is open or not (docs/PEEK-SPLIT.md §4): no pane laid out below its app's, a pane that can't fit
    // refused before anything is opened (behaviors/split.ts). Said when it changes, and in each hello.
    private(set) var appMinimums: [String: CGSize] = [:]
    private(set) var appMinimumsJSON = "{}"
    func setAppMinimums(_ minimums: [String: CGSize]) {
        let (m, text) = Self.minimums(minimums)
        guard m != appMinimums else { return }
        appMinimums = m
        appMinimumsJSON = text
        push(#"{"type":"appMin","apps":"# + text + "}")
    }
    private func readVisible() {
        var frames: [Int: CGRect] = [:]
        for v in visibleHosts { if let b = hostedBounds(v.window) { frames[v.window] = b } }
        core.setFrames(frames)
    }
    // ...said to the page as they change (`hostedFrames`, in its coordinates), and once ([]) when it's one again.
    private var hostedFramesSent: String?
    // (Also in each hello: a page that starts, or starts again, while several are visible knows them at once.)
    // (The core's: page/push.rs `hosted_frames_json`, each visible host's frame read or rect from the content's top left.)
    var hostedFramesJSON: String { core.hostedFramesText(every: true, content: contentFrame) }
    private func sayHostedFrames() {
        let json = hostedFramesJSON
        guard asked, json != hostedFramesSent, hostedFramesSent != nil || !visibleHosts.isEmpty else { return }
        hostedFramesSent = json
        pushLayout(#"{"type":"hostedFrames","frames":"# + json + "}")
    }
    // `r` less `cut`: up to four rects (above, below, left, right of it). (The core's: core/page/holes.rs.)
    nonisolated static func subtract(_ r: CGRect, _ cut: CGRect) -> [CGRect] {
        var out = [MarginRect](repeating: MarginRect(), count: 4)
        let n = out.withUnsafeMutableBufferPointer { margin_page_subtract(r.raw, cut.raw, $0.baseAddress) }
        return out.prefix(n).map(CGRect.init)
    }
    // The ground's cut-outs for holes that may overlap (a card over panes): each one less the ones before it, so the
    // even-odd fill never fills an overlap; a hole kept whole keeps its corners, a piece of one is square. (The core's.)
    nonisolated static func groundHoles(_ list: [(rect: CGRect, radii: [CGFloat])]) -> [WindowGroundView.Hole] {
        let rects = list.map(\.rect)
        let need = withRects(rects) { margin_page_ground_holes($0, $1, nil, 0) }
        var out = [MarginPiece](repeating: MarginPiece(), count: need)
        _ = withRects(rects) { r, n in out.withUnsafeMutableBufferPointer { margin_page_ground_holes(r, n, $0.baseAddress, $0.count) } }
        return out.map { WindowGroundView.Hole(rect: CGRect($0.rect), radii: $0.whole ? list[$0.from].radii : []) }
    }
    // The pointer's slot and the catch fill as the core placed them (read back only when changed); whether the slot did.
    private func placed(slot changedSlot: Bool, region changedRegion: Bool) -> Bool {
        if changedSlot { slot = core.slot }
        if changedRegion { catcher.region = core.region }
        return changedSlot
    }

    // ---- the first click in another pane (PaneClickTap.swift) ----

    // The holes the pointer goes through to while several hosts are visible, each with its window (a card's alone while
    // one is open); empty with one host. The core's.
    private var paneHoles: [(rect: CGRect, window: Int, card: Bool)] { core.paneHoles }
    private var paneOwners: [Int: pid_t] = [:] // each pane window's app (the window server's word, read once a window)
    // What the pane click tap decides with (MarginWindows keeps the tap): only while several hosted windows are visible
    // here, shown, this window on screen in the current Space; nil otherwise (no tap at all then, with no other window
    // hosting several). Published as the holes change (`updateHole`), a field of Margin's takes or lets go of the keys,
    // or the Space changes.
    var paneScene: PaneClickScene? {
        guard hosting, visibleHosts.count > 1, !paneHoles.isEmpty, let slot, pageState == .shown, !isClosed,
              options.harness || window.isVisible, onCurrentSpace() else { return nil }
        var panes: [PaneClickScene.Pane] = []
        for h in paneHoles {
            guard let pid = paneOwners[h.window] ?? hostedPid(h.window) else { continue }
            paneOwners[h.window] = pid
            let shown = visibleHosts.first { $0.window == h.window }
            panes.append(PaneClickScene.Pane(rect: h.rect, pid: pid, window: h.window, card: h.card, tucked: shown?.tucked == true,
                                             beneath: desktopBackings?.documents[h.window] != nil, frame: shown?.frame ?? h.rect))
        }
        if paneOwners.count > 8 { paneOwners = paneOwners.filter { k, _ in paneHoles.contains { $0.window == k } } }
        guard !panes.isEmpty else { return nil }
        let own = [window.windowNumber, panel.windowNumber, backdrop?.windowNumber ?? 0].filter { $0 > 0 }
        return PaneClickScene(panes: panes, focused: visibleHosts.first { $0.focused }?.window, slot: slot, marginWindows: own, fieldHasKeys: pageWantsKeyboard)
    }
    // A windowed app shown alone, as the press tap reads it: its presses never routed to it (`PaneClickScene.Pane.beneath`).
    var desktopScene: PaneClickScene? {
        guard hosting, let backings = desktopBackings, visibleHosts.count <= 1, let hosted, let pid = backings.documents[hosted], let hole, let slot,
              pageState == .shown, !isClosed, options.harness || window.isVisible, onCurrentSpace() else { return nil }
        let own = [window.windowNumber, panel.windowNumber, backdrop?.windowNumber ?? 0].filter { $0 > 0 }
        return PaneClickScene(panes: [.init(rect: hole, pid: pid, window: hosted, beneath: true, frame: hostedFrame ?? hole)], focused: hosted, slot: slot,
                              marginWindows: own, fieldHasKeys: pageWantsKeyboard)
    }
    // Its panel as the press tap reads it (docs/SIDEBAR-PRESS.md; PaneClickTap.swift `PanelPress`): while it hosts, on
    // screen in the current Space, with what the core decides a press's way with (its content, slot, window controls,
    // full screen, and whether a press on Margin's UI leaves the keyboard where it is now: an app shown, no field of
    // Margin's). Nil otherwise. Published as `paneScene` is (each change of the holes, a field's keys, the Space).
    var panelScene: PaneClickScene.Panel? {
        guard hosting, !isClosed, options.harness || window.isVisible, onCurrentSpace(), panel.windowNumber > 0 else { return nil }
        return PaneClickScene.Panel(window: panel.windowNumber, pid: ProcessInfo.processInfo.processIdentifier, content: MarginWindowGeometry.content(of: panel.frame),
                                    slot: slot, controls: controls, fullScreen: isFullScreen, keysStay: core.keysStay)
    }
    // A card open (one of the visible hosts is one): its content's hole, nil: none.
    private var cardHole: CGRect? { visibleHosts.contains { $0.role == .card } ? slot?.holes?.first : nil }

    // The hosted window follows a drag of the sidebar's edge live (the engine's tiles): the hole is the page area as it
    // is meanwhile (its window a frame behind at most), its bounds read again once it's over.
    private var followingPage: Bool { core.read.following }
    // The hosted window's own minimum width (nil: none): its page stops the sidebar's edge where the page area would be
    // narrower (ui/behaviors/resize.ts, host-app.ts `pageMinWidth`). Said once each change, and in each hello.
    private(set) var pageMinimum: CGFloat?
    func setPageMinimum(_ width: CGFloat?) {
        let w = width.map { $0.rounded(.up) }
        guard w != pageMinimum else { return }
        pageMinimum = w
        pushLayout(#"{"type":"pageMin","width":"# + (w.map { String(Int($0)) } ?? "null") + "}")
    }

    // One chance to present the last live row before the next starts.
    // Do not wait for a display that has gone away during the gesture.
    func presentLiveFrame() async {
        guard followingPage, panel.isVisible, !isClosed, let view = panel.contentView else { return }
        await withCheckedContinuation { done in
            FrameWait.after(1, in: view, cap: 0.025) { done.resume() }
        }
    }

    // A followed frame landed (HostEngine `liveFrameLanded`): the hole placed again where the window is now; a split's,
    // every pane's (a tick's tiles landed, before its freeze lets go: the windows and their holes seen together).
    func followedFrame(_ number: Int) {
        guard followingPage, visibleHosts.isEmpty ? hosted == number : visibleHosts.contains(where: { $0.window == number }) else { return }
        splitAnchor?.align()
        if !visibleHosts.isEmpty { readVisible() }
        updateHole()
    }

    private var splitAnchor: LiveSplitAnchor?
    private var anchorRelease: DispatchWorkItem?

    private func anchorSplitInterface() {
        anchorRelease?.cancel()
        anchorRelease = nil
        guard splitAnchor == nil else { return }
        // Horizontal splits keep the base's origin fixed already. Only a change of
        // row needs the additional protection against AppKit carrying children.
        guard options.singleSpace, isFullScreen, usesDirectLayout, !isClosed, window.isOnActiveSpace,
              let first = visibleHosts.first, !visibleHosts.contains(where: { $0.role == .card }),
              visibleHosts.contains(where: { abs($0.rect.minY - first.rect.minY) > 1 }),
              panel.isOnActiveSpace, panel.level == window.level else { return }
        let backing = backdrop.flatMap { $0.parent === window ? $0 : nil }
        guard backing == nil || backdropBelow,
              let anchor = LiveSplitAnchor(base: window, panel: panel, backing: backing, frame: interfaceFrame) else { return }
        splitAnchor = anchor
        // Detachment must preserve visibility, stacking and Space membership.
        let order = Self.serverOrder()
        guard panel.isVisible, panel.isOnActiveSpace, let top = order.firstIndex(of: panel.windowNumber),
              visibleHosts.allSatisfy({ (order.firstIndex(of: $0.window) ?? -1) > top }),
              backing.map({ $0.isVisible && $0.isOnActiveSpace && ($0.serverLayer(read: serverLevel) ?? 0) < 0 }) ?? true else {
            attachPanel("keeping the split on its display")
            return
        }
    }

    private func restoreSplitInterface() {
        guard let anchor = splitAnchor else { return }
        anchorRelease?.cancel()
        anchorRelease = nil
        splitAnchor = nil
        anchor.restore()
        // Rejoining a raised parent can change the backing's server level.
        if let b = backdrop, b.parent === window, (b.serverLayer(read: serverLevel) ?? 0) >= 0 {
            takeOutBackdrop(b)
        }
    }

    func followsPage(_ on: Bool) {
        guard core.setFollowing(on) else { return }
        if on {
            anchorSplitInterface()
            if !visibleHosts.isEmpty { readVisible() }
        } else {
            // The final placement can still move the base. Rejoin when it
            // reports the windows, or if no placement follows a cancellation.
            if splitAnchor != nil {
                let end = DispatchWorkItem { [weak self] in self?.restoreSplitInterface() }
                anchorRelease = end
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35, execute: end)
            }
            readHosted()
            // (A split's windows' bounds read again once the drag is over, and said to the page: none were meanwhile.)
            if !visibleHosts.isEmpty { readVisible(); sayHostedFrames() }
        }
        updateHole()
    }

    // A window of the engine's in Margin's Space that isn't shown yet (a new app's, read; a browser's made ready out of
    // sight): what the `order` mechanism orders this window above meanwhile; nil: no more. (The `level` mechanism needs
    // no window: it's above every normal one.)
    func cover(_ number: Int?) {
        guard core.setCovering(number) else { return }
        keepFront()
    }

    // A normal window of another app on screen in this window's Space that the person opened (a hosted app's Settings,
    // a second document: HostEngine `others`): it comes in front, this window right below it at the normal level until
    // it's gone (nil).
    func yield(to number: Int?) {
        guard core.setYielding(number) else { return }
        Diagnostics.note("Margin's window \(id): \(number.map { "another window (\($0)) in its Space: let in front of it" } ?? "no other window in its Space: in front again")")
        keepFront()
    }

    // ---- in front of what it hosts ----

    // The one place Margin's window is put in front of what it hosts (FrontMechanism: MarginWindow.swift), called
    // whenever that could have changed: its full screen, what it hosts, an app activated, its window key or main, a
    // press (the `order` mechanism only), a yield over. In full screen and not yielding: raised a level (`level`), or
    // ordered right above the hosted window (`order`); a yield over, both: the raised level and ordered above the hosted
    // window again. Nothing at all while its window isn't on the current Space (the person is on another Space: a
    // change made then is one the window server may not show, and a read then says nothing). What the window server
    // holds is never read here, right after a change: the poll's read at rest says (`frontRead`).
    func keepFront() {
        guard !isClosed, onCurrentSpace() else { return }
        let k = core.keepFront(level: window.level.rawValue, now: now)
        if k.level != 0 { setLevel(k.level == 2 ? FrontMechanism.raised : .normal) }
        if k.has_above { orderAbove(Int(k.above)) }
        if k.has_below {
            window.order(.below, relativeTo: Int(k.below))
            panelOnTop()
        }
    }

    // Its level, and its panel's: always the same (the panel's own UI above every normal window exactly when this one is).
    private func setLevel(_ level: NSWindow.Level) {
        window.level = level
        if panel.level != level { panel.level = level }
        // (Its backdrop never follows it up: below every normal window whatever this one's level.)
        if let b = backdrop, b.parent === window, b.level != MarginBackdrop.level { b.level = MarginBackdrop.level }
    }

    // Ordered right above a window, its panel right above it (AppKit keeps a child above its parent; said again).
    private func orderAbove(_ number: Int) {
        window.order(.above, relativeTo: number)
        panelOnTop()
    }

    private func panelOnTop() {
        guard panel.parent === window || splitAnchor != nil, panel.isVisible || options.harness else { return }
        panel.order(.above, relativeTo: window.windowNumber)
    }

    // What the engine's poll read at rest (HostEngine `lookFront`: its on-screen list, Margin's Space current before and
    // after it): this window's layer by the window server and whether it's above the hosted window in that order. The
    // check that would have caught the whole of 2026-11-17's session (his log 06:32:56-06:36: the hosted Safari above
    // Margin's window at every activation, the card's corners gone, the palette drawn behind it):
    // - the hosted window above this one: put right at once (its level set again if that's the way, ordered above it),
    //   said once until all is well again;
    // - the level's way: the raised level not held by the window server on two reads at rest at least `missApart`
    //   apart (none held between) goes on by its order, said once. A read is at rest only if it's `settle` after this
    //   window last changed its own level or order and after the current Space last changed, with nothing let in front
    //   and its window on the current Space: a read right after a change, during a yield or a Space change says nothing
    //   (06:32:56.269: the read right after a yield's end, during his swipe, was taken as macOS refusing the level);
    // - the order's way, fallen back to (not asked for: `MarginFront`): the raised level tried again every `probeEvery`;
    //   held at the next read at rest, back to it (said once).
    // (The rules and their times are the core's: core/page/front.rs, `SETTLE`, `MISS_APART`, `PROBE_EVERY`.)
    func frontRead(_ read: HostEngine.FrontRead) {
        guard !isClosed, levelBeforeLift == nil, core.frontReads(read.hosted), onCurrentSpace() else { return }
        let ops = core.frontRead(hosted: read.hosted, layer: read.marginLayer, above: read.marginAbove, level: window.level.rawValue, now: now)
        for op in ops {
            switch op.kind {
            case 1: setLevel(.normal)
            case 2: setLevel(FrontMechanism.raised)
            case 3: orderAbove(Int(op.arg))
            case 4: Diagnostics.warn("Margin's window \(id): the hosted window \(read.hosted) above it in the window server's order (its layer \(read.marginLayer), kept in front by its \((op.arg == 1 ? FrontMechanism.order : .level).rawValue)): in front of it again")
            case 5: Diagnostics.note("Margin's window \(id): in front by its level (\(read.marginLayer), held by the window server)")
            case 6: Diagnostics.warn("Margin's window \(id): its raised level isn't held by the window server (it says \(read.marginLayer) at reads \(op.arg) ms apart, at rest): kept in front by its order instead, the level tried again every 5 s")
            case 7: Diagnostics.note("Margin's window \(id): its raised level held by the window server again (\(read.marginLayer)): in front by its level again")
            default: break
            }
        }
    }

    // A window's level as the window server has it (its layer).
    nonisolated static func serverLayer(_ number: Int) -> Int? {
        guard let n = CGWindowID(exactly: number), let list = CGWindowListCopyWindowInfo(.optionIncludingWindow, n) as? [[String: Any]] else { return nil }
        return (list.first?[kCGWindowLayer as String] as? NSNumber)?.intValue
    }

    // ---- the page card's state (the theme's root: `m-page-state`) ----

    // `shown`: a hosted window is in place in the page area and ready: the page area is a hole (nothing drawn there by
    // the page or by this window, the pointer through it). `loading`: an item is being opened, prepared or placed again:
    // the page card opaque with the theme's loader, the pointer Margin's; whatever the engine does meanwhile is behind
    // it. `empty`: nothing to show: the theme's launcher. From `shown` or `empty` to something not known to be slow (the
    // session's show of a prepared item: tens of ms), what's drawn stays for `loaderGrace`; the engine's own slow step
    // (`setLoading`) is `loading` at once. From `elsewhere` (its card, the theme's loader faded and still), the loader
    // at once: the card brightens and turns as its item comes back (Tirth, 2026-11-20: the launcher was drawn for the
    // grace in between).
    private func settlePage() {
        graceTimer?.invalidate()
        graceTimer = nil
        let t = now()
        let s = core.settle(now: t)
        guard s.grace else { return applyPage(s) }
        graceTimer = Timer.scheduledTimer(withTimeInterval: max(0, s.deadline - t), repeats: false) { [weak self] _ in
            MainActor.assumeIsolated { self?.graceOver() }
        }
        // (The hole stays open meanwhile, and follows the window shown: the new one comes in before the old one leaves.)
        if s.hole_again { updateHole() }
    }

    // The grace is over and the item still isn't in place: the loader. (A test calls it for its own clock.)
    func graceOver() {
        graceTimer?.invalidate()
        graceTimer = nil
        applyPage(core.graceOver())
    }

    // The state the core applied, carried out.
    private func applyPage(_ s: MarginSettled) {
        // (The hole closed, or opened, before the page hears: leaving `shown`, the ground covers the page area at once;
        // into it, the theme's loader is still drawn over the hole until the page fades it.)
        updateHole()
        // (Shown with no field of Margin's wanting them: the panel never keeps the keys over the app shown.)
        if s.shown, !pageWantsKeyboard, hasKeys || panel.allowKey || (!options.harness && panel.isKeyWindow) { letGoKeys() }
        if s.changed {
            let state = pageState, label = loaderLabel
            Diagnostics.note("Margin's window \(id): page \(state.rawValue)\(hole.map { " (the hole \(Int($0.minX)),\(Int($0.minY)) \(Int($0.width))×\(Int($0.height)))" } ?? "")")
            pageStates.append(state.rawValue + (label.map { " " + $0 } ?? ""))
            if pageStates.count > 200 { pageStates.removeFirst(pageStates.count - 200) }
            pushLayout(pageStateJSON)
        }
        keepFront()
    }

    // (The core's: page/push.rs `state_message`, the same bytes as before.)
    var pageStateJSON: String { core.stateMessage }

    // The browser's copy asked to show the item is slow, or no longer (the session's, docs/LINK-RESILIENCE.md §1 rule
    // 8): the loader at once, and its page told, which says "Safari is slow…" under it.
    // The covered route on the Mac (decisions/2026-12-19-pane-toolbar-covered.md): Safari's toolbar over a window-mode
    // pane (its title bar and toolbar, `band` points) lies under Margin's window above the page area; what the room
    // above doesn't hold is a strip its page draws at the page area's top (`hostStrip`, core page `strip`), the panes and
    // the page area below it. Nil: none. Its holes cut again and the windows placed again as it changes.
    var strip: CGFloat { core.strip }
    // How far the strip moved (its new height less its old: 0, none changed); its hosted windows' rects follow it.
    @discardableResult func setBand(_ band: CGFloat?) -> CGFloat {
        let was = core.strip
        guard core.setBand(band) else { return 0 }
        defer { if hosting { owner?.onPageRect?(self, window.pageRect); owner?.onPanes?(self) } }
        Diagnostics.note("Margin's window \(id): \(core.strip > 0 ? "a strip of \(Int(core.strip)) pt over the page area's top (a window's toolbar under Margin's window)" : "no strip over the page area's top")")
        sayStrip()
        updatePage()
        return core.strip - was
    }
    // Whether Safari's windows have no toolbar (MarginWindows `setSafariBare`), told to its page.
    func sayBare() {
        push(#"{"type":"hostBare","on":"# + (owner?.safariBare == true ? "true" : "false") + "}")
    }
    private func sayStrip() {
        guard asked else { return }
        stripSaid = core.strip
        push(#"{"type":"hostStrip","height":"# + "\(Int(core.strip.rounded(.up)))}")
    }
    // The strip its page was last told (`sayStrip`).
    private var stripSaid: CGFloat = 0
    // The strip is the band past the page area's top inset, so it moves with the page's own layout too: the toolbar
    // turned off or on (its room above the page area gone or back: 12 pt to 44 in Arcadia), a theme with another top.
    // Its page told again then, and its windows placed again, as a new band does (`setBand`). Before, only a new band
    // said it: the toolbar turned off over a split left a 12 pt strip drawn over a 44 pt one (the real Mac 2026-12-19).
    private func followStrip() {
        guard asked, core.strip != stripSaid else { return }
        Diagnostics.note("Margin's window \(id): its page's top moved: \(core.strip > 0 ? "a strip of \(Int(core.strip)) pt over the page area's top now" : "no strip over the page area's top now")")
        sayStrip()
        if hosting { owner?.onPageRect?(self, window.pageRect); owner?.onPanes?(self) }
    }
    func setCopySlow(_ on: Bool) {
        guard core.setCopySlow(on) else { return }
        settlePage()
        pushLayout(pageStateJSON)
    }

    // Margin's start held up (HostedSession `holdStartup`): what's wrong, on the start screen with its two choices.
    var startupStuck: String? { core.text(.stuck) }
    func setStartupStuck(_ why: String?) {
        guard core.setStuck(why) else { return }
        Diagnostics.note("Margin's window \(id): the start screen \(why == nil ? "no longer held up" : "held up: what's wrong said, Try again and Continue without Safari")")
        push(pageStateJSON)
    }
    // Margin's start (HostedSession `startup`): its loader says "Getting you started…", not "Opening …" (the page's words).
    private var starting: Bool { core.read.starting }

    // A top inset change moves the transparent base. AppKit can move its
    // child after windowDidMove has already run. Keep the interface over the
    // same display, including displays above or left of the primary.
    nonisolated static func panelSlipped(_ frame: CGRect, display: CGRect) -> Bool {
        frame.size == display.size && frame.minX == display.minX && frame.intersects(display) &&
            abs(frame.minY - display.minY) > 1
    }
    private func alignGroupPanel() {
        if let splitAnchor { splitAnchor.align(); return }
        guard options.singleSpace, isFullScreen, usesDirectLayout, !isClosed,
              homePanel.parent === window, homePanel.isVisible else { return }
        let target = interfaceFrame
        if Self.panelSlipped(homePanel.frame, display: target) {
            homePanel.setFrame(target, display: false)
        }
    }

    // The hosted window's bounds read from the window server (kept: a layout report, a pointer move never reads them).
    private func readHosted() {
        let priorTop = hostedFrame?.minY
        core.setHostedFrame(hosted.flatMap { hostedBounds($0) })
        if priorTop != hostedFrame?.minY { alignGroupPanel() }
        let corners = hosted.flatMap { hostedCorners($0) }
        core.setHostedCorners(corners)
        if let hosted { windowAppCorners[hosted] = corners }
        sayHostedFrame()
    }
    // ...and said to the page as they change, in its coordinates (top left in the content; null: none hosted): a theme
    // with a bigger page area waits for the hosted window to take it before it shows (overlay.ts swapTheme).
    private var hostedFrameSent: String?
    // (The core's: page/push.rs `hosted_frame_json`.)
    private var hostedFrameJSON: String { core.hostedFramesText(every: false, content: contentFrame) }
    private func sayHostedFrame() {
        let json = hostedFrameJSON
        guard asked, json != hostedFrameSent else { return }
        hostedFrameSent = json
        pushLayout(#"{"type":"hostedFrame","rect":"# + json + "}")
    }

    // The hole: where the hosted window shows through, only while the page is `shown`: its bounds inside the page area
    // (a window-mode app's window is smaller than it; one kept at a frame it had before the page area moved isn't the
    // page area's either). There, the window's own background is clear and the ground view fills everything else in
    // the theme's frame colour (around a smaller window, in a gap, under the loader; the window's own colour when the
    // page says none); the corners rounded where the hole's meet the page card's. Nowhere else, and in no other state, is anything of this
    // window see-through. The pointer's slot and the catch fill follow it.
    // The pointer's way looked at again whenever the slot changes (`pointerAgain`).
    // Its page told the holes as they change (`groundHoles`, the core's: page `ground_holes_message`): a space's background
    // is drawn everywhere but there (ui/background.ts `holes`), never over a hosted window; a switch's freeze waits for
    // the page to draw it, as for the holes' other pushes (a layout push, numbered).
    // The system's light or dark told to its page (`systemAppearance`), once its page is up and as it changes: the page's
    // own media query is the shown space's (`followAppearance`), so a space that follows the system, drawn beside it (a
    // swipe) or on its Library card, is drawn in the system's from this (ui/runtime.ts systemDark).
    private var systemAppearanceSent: Bool?
    func saySystemAppearance() {
        guard asked else { return }
        let dark = NSApplication.shared.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
        guard dark != systemAppearanceSent else { return }
        // (The system's window colour is the appearance's: drawn again.)
        if !windowAppGrounds.isEmpty {
            for view in windowAppGrounds.values { view.clear() }
            updateHole()
        }
        systemAppearanceSent = dark
        push(#"{"type":"systemAppearance","dark":"# + (dark ? "true" : "false") + "}")
    }
    // The wallpaper cut expands only around the app whose real window is smaller
    // than its pane. Hit testing continues to use the original, unexpanded holes.
    private(set) var windowAppGrounds: [Int: WindowGroundView] = [:]
    var windowAppGround: WindowGroundView? { hosted.flatMap { windowAppGrounds[$0] } }
    private var windowAppGroundMessage: String?

    // A window's own edge, a light line the window server draws round it, just inside its bounds (macOS 27): the surround is
    // drawn this far over it, so the app sits in the page with no border. Drawn only: the pointer's hole stays the window's.
    nonisolated static let windowRim: CGFloat = 3
    // `opening` less the rim along each edge that's the window's own (short of its card, or at the window's bounds): an
    // edge the page cuts the window at has none. A corner between two such edges follows the window's own (`corners`).
    nonisolated static func rimless(_ opening: CGRect, radii: [CGFloat], card: CGRect, window: CGRect?, corners: [CGFloat]?) -> WindowGroundView.Hole {
        let kept = WindowGroundView.Hole(rect: opening, radii: radii)
        // (Corners read as square: a full-screen window's, which has no rim.)
        guard min(opening.width, opening.height) > 8 * windowRim, corners?.allSatisfy({ $0 == 0 }) != true else { return kept }
        func own(_ edge: (CGRect) -> CGFloat) -> Bool {
            abs(edge(opening) - edge(card)) > 0.5 || window.map { abs(edge(opening) - edge($0)) <= 0.5 } == true
        }
        let left = own(\.minX), top = own(\.minY), right = own(\.maxX), bottom = own(\.maxY)
        func inset(_ its: Bool) -> CGFloat { its ? windowRim : 0 }
        let rect = CGRect(x: opening.minX + inset(left), y: opening.minY + inset(top),
                          width: opening.width - inset(left) - inset(right), height: opening.height - inset(top) - inset(bottom))
        let both = [top && left, top && right, bottom && right, bottom && left]
        return .init(rect: rect, radii: (0..<4).map { i in
            let hole = i < radii.count ? radii[i] : 0
            guard both[i] else { return hole }
            return max(0, max(hole, corners.flatMap { i < $0.count ? $0[i] : nil } ?? 0) - windowRim)
        })
    }
    private var windowAppCorners: [Int: [CGFloat]] = [:] // (each shown window's own corners: the hosted one's as its bounds are read, a pane's once)

    private func updateWindowAppGround() {
        guard owner?.windowedApp != nil, let content = panel.contentView, let page = window.pageRect, !page.isEmpty,
              let hole = ground.hole, cardHole == nil, !visibleHosts.contains(where: { $0.role == .card }) else {
            for view in windowAppGrounds.values { view.removeFromSuperview() }
            windowAppGrounds.removeAll()
            windowAppCorners.removeAll()
            windowAppGroundMessage = nil
            return
        }
        let origin = contentFrame.origin
        func local(_ rect: CGRect) -> CGRect { rect.offsetBy(dx: -origin.x, dy: -origin.y) }
        var cuts = [WindowGroundView.Hole(rect: hole, radii: ground.radii)] + ground.extras
        var keep = Set<Int>()
        func surround(_ number: Int, _ area: CGRect, _ opening: CGRect) {
            let card = local(area.intersection(page))
            guard !card.isEmpty, card.contains(opening),
                  let index = cuts.firstIndex(where: { $0.rect == opening }),
                  owner?.windowedApp?(number) != nil else { return }
            if windowAppCorners[number] == nil { windowAppCorners[number] = hostedCorners(number) }
            // (Nothing to draw round one that fills its card, unless its corners say it's a window with a rim.)
            guard card != opening || windowAppCorners[number]?.contains(where: { $0 > 0 }) == true else { return }
            keep.insert(number)
            let view = windowAppGrounds[number] ?? WindowGroundView(frame: .zero)
            if view.superview == nil {
                windowAppGrounds[number] = view
                view.layer?.masksToBounds = true
                content.addSubview(view, positioned: .above, relativeTo: ground)
            }
            let rect = ScreenGeometry.appKitRect(card, mainHeight: contentFrame.height)
            if view.frame != rect { view.frame = rect }
            // (A window that fills its card: the ground's own hole there, its corners kept; only the rim is drawn over.)
            let fills = card == opening, radius = window.pageRadius, radii = cuts[index].radii
            if view.layer?.cornerRadius != radius { view.layer?.cornerRadius = radius }
            let round: [CACornerMask] = [.layerMinXMaxYCorner, .layerMaxXMaxYCorner, .layerMaxXMinYCorner, .layerMinXMinYCorner]
            let mask = CACornerMask(round.enumerated().filter { !fills || $0.offset < radii.count && radii[$0.offset] > 0 }.map(\.element))
            if view.layer?.maskedCorners != mask { view.layer?.maskedCorners = mask }
            let frame = (number == hosted ? hostedFrame : fills ? hostedBounds(number) : nil).map(local)
            let hole = Self.rimless(opening, radii: radii, card: card, window: frame, corners: windowAppCorners[number])
            view.show(color: .windowBackgroundColor,
                      hole: hole.rect.offsetBy(dx: -card.minX, dy: -card.minY), radii: hole.radii)
            // (The app's own colours, live.)
            view.tone(opening.offsetBy(dx: -card.minX, dy: -card.minY), sizing: owner?.windowSizesItself?(number) == true)
            if !fills { cuts[index] = .init(rect: card, radii: Array(repeating: radius, count: 4)) }
        }
        if visibleHosts.count > 1 {
            for h in paneHoles {
                if let v = visibleHosts.first(where: { $0.window == h.window }) { surround(h.window, v.rect, local(h.rect)) }
            }
        } else if let hosted {
            surround(hosted, core.backdropGround ? page : hole.offsetBy(dx: origin.x, dy: origin.y), hole)
        }
        windowAppCorners = windowAppCorners.filter { n, _ in n == hosted || visibleHosts.contains { $0.window == n } }
        for n in windowAppGrounds.keys where !keep.contains(n) {
            windowAppGrounds.removeValue(forKey: n)?.removeFromSuperview()
        }
        guard !keep.isEmpty else { windowAppGroundMessage = nil; return }
        let parts = cuts.map { cut -> String in
            let r = cut.rect
            let box = [r.minX, r.minY, r.width, r.height]
            let radii = cut.radii.count == 4 ? cut.radii : [0, 0, 0, 0]
            return #"{"rect":\#(box),"radii":\#(radii)}"#
        }
        windowAppGroundMessage = #"{"type":"groundHoles","holes":[\#(parts.joined(separator: ","))]}"#
    }

    private var groundHolesSent: String?
    private func sayGroundHoles() {
        let json = windowAppGroundMessage ?? core.groundHolesMessage
        guard asked, json != groundHolesSent else { return }
        groundHolesSent = json
        pushLayout(json)
    }
    // One overlay per visible window-mode app. Keep the rest of the title bar native and draggable.
    // A late AX reply can only update the presentation that requested it.
    private final class ButtonCover {
        let pid: pid_t
        let view = NSVisualEffectView()
        // Each button painted out with what lies right round it (AppColorFill.swift), so what the app shows through its
        // toolbar goes on across it. In place of the material where the window server can draw it.
        private(set) lazy var patch = AppColorPatch.make()
        func remove() { view.removeFromSuperview(); patch?.removeFromSuperview() }
        var buttons: [CGRect]? // in the window, from its top left
        var measuring = false
        var unanswered = 0 // reads in a row the app didn't answer
        var measuredSize: CGSize?
        var nextRead = 0.0
        var misses = 0
        var same = 0 // reads in a row that said the same: looked at less and less often (an app's controls rarely move)
        init(_ pid: pid_t) {
            self.pid = pid
            // AppKit composites the live toolbar under the material. No screen pixels
            // enter Margin. Its opaque accessibility fallback follows the system.
            view.blendingMode = .behindWindow
            view.material = .underWindowBackground
            view.state = .active
            view.wantsLayer = true
            view.layer?.cornerRadius = 5
            view.layer?.masksToBounds = true
        }
    }
    var titleButtons: (pid_t, Int) async -> [CGRect]? = { pid, number in
        await HostAX().titleButtons(pid: pid, window: number)
    }
    private var buttonCovers: [Int: ButtonCover] = [:]
    private var buttonHits: [CGRect] = []

    // Its title controls among what Accessibility lists (its zoom and its full-screen button are one), and what they take.
    static func titleButtons(_ listed: [CGRect]) -> [CGRect] {
        listed.reduce(into: []) { out, b in
            guard (5...28).contains(b.width), (5...28).contains(b.height), (0...130).contains(b.minX), (0...60).contains(b.minY),
                  !out.contains(b) else { return }
            out.append(b)
        }
    }
    static func titleButtonArea(_ buttons: [CGRect]) -> CGRect? {
        let area = buttons.reduce(CGRect.null) { $0.union($1) }
        guard !area.isNull, area.height <= 30 else { return nil }
        return area.insetBy(dx: -4, dy: -3)
    }

    // Use the existing host poll for late or replaced title controls. Movement uses
    // cached relative coordinates immediately and never waits for Accessibility.
    func refreshWindowControls() {
        guard !buttonCovers.isEmpty, !isClosed, !followingPage, !pageLent,
              onCurrentSpace(), options.harness || (panel.isVisible && panel.alphaValue > 0 && visible()) else { return }
        for (number, cover) in buttonCovers where !cover.measuring && now() >= cover.nextRead {
            guard let size = cover.measuredSize, owner?.windowedApp?(number) == cover.pid else { continue }
            measureControls(cover, number, size: size)
        }
    }

    private func measureControls(_ cover: ButtonCover, _ number: Int, size: CGSize) {
        guard !cover.measuring, !isClosed else { return }
        cover.measuring = true
        let pid = cover.pid
        Task { [weak self, weak cover, titleButtons] in
            let listed = await titleButtons(pid, number)
            guard let self, let cover, !self.isClosed, self.buttonCovers[number] === cover else { return }
            cover.measuring = false
            cover.measuredSize = size
            guard self.owner?.windowedApp?(number) == pid else { return }
            // (An app too busy to answer, scrolling or loading, still has its buttons: the cover stays as it is, asked again.
            // Two such reads in a row took it away, 2026-12-22.)
            guard let listed else {
                cover.unanswered = min(cover.unanswered + 1, 5)
                cover.nextRead = self.now() + 0.15 * pow(2, Double(cover.unanswered - 1)) // 0.15 s … 2.4 s
                return
            }
            cover.unanswered = 0
            let own = Self.titleButtons(listed), buttons = Self.titleButtonArea(own) == nil ? nil : own
            cover.misses = buttons == nil ? cover.misses + 1 : 0
            cover.same = cover.buttons == buttons ? cover.same + 1 : 0
            cover.nextRead = self.now() + ((1...2).contains(cover.misses) ? 0.15 : cover.same < 4 ? 1.5 : 6)
            // One dropped AX reply should not blink a known good cover off.
            guard cover.misses != 1, cover.buttons != buttons else { return }
            cover.buttons = buttons
            self.updateHole()
        }
    }

    private func updateButtonCovers() -> Bool {
        guard let content = panel.contentView, owner?.windowedApp != nil || !buttonCovers.isEmpty else { return false }
        var panes: [(Int, CGRect)] = []
        if visibleHosts.count > 1 {
            panes = paneHoles.map { ($0.window, $0.rect) }
        } else if let hosted, let hole {
            panes = [(hosted, hole)]
        }
        var shown = Set<Int>()
        var next: [CGRect] = []
        for (number, clip) in panes {
            guard let pid = owner?.windowedApp?(number), let frame = number == hosted ? hostedFrame : hostedBounds(number) else { continue }
            shown.insert(number)
            if buttonCovers[number]?.pid != pid {
                buttonCovers[number]?.remove()
                buttonCovers[number] = ButtonCover(pid)
            }
            guard let cover = buttonCovers[number] else { continue }
            if cover.measuredSize != frame.size && !followingPage {
                measureControls(cover, number, size: frame.size)
            }
            guard let buttons = cover.buttons, let area = Self.titleButtonArea(buttons) else { cover.remove(); continue }
            let rect = area.offsetBy(dx: frame.minX, dy: frame.minY).intersection(clip)
            let view = cover.view
            guard !rect.isEmpty else { cover.remove(); continue }
            if view.superview == nil {
                content.addSubview(view, positioned: .below, relativeTo: webView)
            }
            let hit = rect.offsetBy(dx: -contentFrame.minX, dy: -contentFrame.minY)
            view.frame = CGRect(x: hit.minX, y: contentFrame.height - hit.maxY, width: hit.width, height: hit.height)
            // (Where the pane shows them whole, with what they're filled from.)
            let own = buttons.map { b -> CGRect in
                let r = b.offsetBy(dx: frame.minX, dy: frame.minY)
                return CGRect(x: r.minX - contentFrame.minX, y: contentFrame.height - (r.maxY - contentFrame.minY), width: r.width, height: r.height)
            }
            let past = AppColorPatch.grow + AppColorPatch.gap
            if clip.contains(area.insetBy(dx: 4 - past, dy: 3 - past).offsetBy(dx: frame.minX, dy: frame.minY)), let patch = cover.patch {
                if patch.superview == nil { content.addSubview(patch, positioned: .above, relativeTo: view) }
                patch.cover(own)
                view.isHidden = true
            } else {
                cover.patch?.removeFromSuperview()
                view.isHidden = false
            }
            next.append(hit)
        }
        for number in buttonCovers.keys where !shown.contains(number) {
            buttonCovers.removeValue(forKey: number)?.remove()
        }
        guard next != buttonHits else { return false }
        buttonHits = next
        return true
    }

    private func updateHole() {
        var changed = placeHole()
        if updateButtonCovers() {
            // Publish through the same hit geometry as menus, including the first press in another pane.
            core.setHits(hits + buttonHits, captureAll: captureAll)
            changed = placeHole() || changed
        }
        if changed { pointerAgain() }
        sayGroundHoles()
        sayPanesCover()
        owner?.paneSceneChanged()
    }
    private func placeHole() -> Bool {
        // (A follow: the hosted window's bounds read again at each placing, the hole where it is, a frame or more behind
        // the page's card as it takes each rect; the ground in the gap, never the backdrop. The model's bounds: no wait
        // for this process's transaction, issue #14.)
        // Splits read a batch at the beginning, on accepted placements,
        // and on landings. Reuse it for layout, hit and button updates.
        if followingPage, visibleHosts.isEmpty { core.setFollowFrame(hosted.flatMap { hostedBounds($0) }) }
        let out = core.placeHole(content: contentFrame)
        let fill = out.fill.map { NSColor($0) } ?? .windowBackgroundColor
        switch out.ground {
        case .one(let hole, let radii):
            // (The ground drawn with its hole before the window's own background goes: no frame of it see-through elsewhere.)
            ground.show(color: fill, hole: hole, radii: radii)
            if panel.backgroundColor != .clear { panel.backgroundColor = .clear }
        case .several(let holes):
            ground.show(color: fill, holes: holes)
            if panel.backgroundColor != .clear { panel.backgroundColor = .clear }
        case .none:
            if panel.backgroundColor != fill { panel.backgroundColor = fill }
            ground.clear()
        }
        // (Behind a window-mode app's window, smaller than the page area: the page's colour, so what its window leaves
        // see-through in its own bounds, its rounded corners or a margin it draws nothing in, isn't a grey box around it.
        // Else the system's window colour, behind a full-screen app's glass.)
        updateWindowAppGround()
        syncBackings()
        let behind = core.backdropGround && windowAppGround == nil ? fill : (hosted.flatMap { windowAppGrounds[$0]?.color } ?? NSColor.windowBackgroundColor)
        if let backdrop, backdrop.backgroundColor != behind { backdrop.backgroundColor = behind }
        // The pointer's slot: the hole, less what the theme draws over it that takes the pointer (`hits`: the palette, a
        // menu, a notice) and the page card's rounded corners where the hole's are its; several: each one's hole (a
        // card's content alone while one is open). The core's (`PagePointer`).
        return placed(slot: out.slot, region: out.region)
    }

    // Where the hosted window goes while hosting: the page area from its own layout, measured in full screen at its
    // size (the theme's frame around it), and the display's full-screen area its own Space lays it out in. Nil until then.
    // The area is this window's own frame: a full-screen window, laid out exactly where the hosted window's own Space
    // lays out its full-screen window (seen 2026-11-15: the display's frame less its top safe-area inset said 0,32
    // 1512×950, both windows were at 0,33 1512×949, so the hosted window landed a point below the page area).
    // `display`: the screen's whole frame (a hosted window's tile in Margin's Space is laid out in it). Nil also while
    // this window isn't its screen's width: a tile added to or taken out of its Space lays it out as a split's half for a
    // moment (under the freeze; the engine sets its rect back at once), never a page area to place anything at. Only a
    // layout its page measured hosting: the launcher's, from before, has the sidebar docked whatever Keep open says,
    // and a hidden sidebar's page area is wider: placed by it, the window would be placed again at once. (The core's.)
    var hostedPlacement: HostPlacement? { core.hostedPlacement(content: contentFrame, display: displayFrame) }
    // Its page in the core and its content's and display's frames now: the session reads a drag's frame there (typed).
    var pageFrame: (page: OpaquePointer?, content: CGRect, display: CGRect?)? { (core.pointer, contentFrame, displayFrame) }

    // The page area as its page draws it now, not hosting (its launcher's layout), in full screen at its size: where a
    // browser's window made ready out of sight is placed (hosting's rect too while the sidebar is docked). Nil until
    // measured. (The core's.)
    var idlePlacement: HostPlacement? { core.idlePlacement(content: contentFrame) }

    // A window's bounds by the window server (CGWindowListCopyWindowInfo: no permission needed for bounds). Each such read
    // waits for this process's Core Animation transaction to reach the window server (SLSConnectionSynchronizeSLSCATransaction),
    // which held Margin's page's frames back on the main thread (issue #14): the shell's private read is used where there's one.
    // The windows on the screen, front to back, by number (the window server's order). Empty: unread.
    nonisolated static func serverOrder() -> [Int] {
        guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] else { return [] }
        return list.compactMap { ($0[kCGWindowNumber as String] as? NSNumber)?.intValue }
    }
    nonisolated static func serverBounds(_ number: Int) -> CGRect? {
        guard let n = CGWindowID(exactly: number), let list = CGWindowListCopyWindowInfo(.optionIncludingWindow, n) as? [[String: Any]],
              let raw = list.first?[kCGWindowBounds as String] else { return nil }
        return CGRect(dictionaryRepresentation: raw as! CFDictionary)
    }

    // Its page asked to measure now (overlay.ts `measure`): it reads the size the web view has, drawn or not.
    func remeasure() {
        guard hosting, asked else { return }
        push(#"{"type":"measure"}"#)
    }

    // The window's buttons where the theme draws its window controls (AppKit's own place when it draws none).
    func placeButtons() {
        if enteringFirst || revealing { return window.hideLaunchButtons() }
        guard let controls, !isFullScreen,
              let close = window.standardWindowButton(.closeButton), let mini = window.standardWindowButton(.miniaturizeButton),
              let zoom = window.standardWindowButton(.zoomButton), let bar = close.superview else { return }
        let step = mini.frame.minX - close.frame.minX
        let origins = MarginWindowGeometry.buttonOrigins(controls: controls, button: close.frame.size, step: step > 0 ? step : 20)
        let height = interfaceFrame.height
        for (button, origin) in zip([close, mini, zoom], origins) {
            // Top left in the content (the window) → the button's superview's own coordinates.
            let inWindow = NSRect(x: origin.x, y: height - origin.y - button.frame.height, width: button.frame.width, height: button.frame.height)
            let placed = bar.convert(inWindow, from: nil).origin
            if button.frame.origin != placed { button.setFrameOrigin(placed) }
        }
    }

    // ---- the pointer (Margin's mouse monitors, the window server's coordinates: top left) ----

    // Whether the pointer goes through Margin's panel (to what it hosts) is the core's (`PageCore`: windowed, the
    // window's buttons are the base's, under the panel where the theme draws its window controls).
    // The pointer as the last move left it (with whether a button was held): the harness's pointer (its moves are
    // the tests' own); the real one is read from the window server (`NSEvent.mouseLocation`).
    private var lastPointer: (at: CGPoint, buttonsDown: Bool)?
    // The slot changed under a pointer that may be still (a card or a pane opening or closing, a layout's change, the
    // page's hits, the loader): where it is looked at again at once, so a still pointer over what's Margin's now is
    // Margin's without a move (the real screen, 2026-11-21: the preview card opened under a still pointer, which was last
    // over the page's hole, and Safari's toolbar resting under Margin's card bar showed its tooltip there). Only when
    // the slot changes, never in a drag's frames (the page area followed live) nor with a button held (a drag keeps its
    // way). Only a change of ownership needs a new hover sample.
    private func pointerAgain() {
        guard !followingPage, window.isVisible || options.harness else { return }
        let now = options.harness ? lastPointer : (at: PointerWatch.location, buttonsDown: PointerWatch.buttonsDown)
        guard let now, !now.buttonsDown else { return }
        let wasIgnoring = ignoring
        let content = contentFrame
        setIgnoring(core.again(now.at, content: content))
        if wasIgnoring != ignoring {
            hover(now.at, content: content, inside: content.contains(now.at), buttonsDown: false)
        }
    }

    // Each pointer event: its way, its hover, the cut pane it's over and the position its page wants (one typed call).
    func pointerMoved(_ at: CGPoint, buttonsDown: Bool = PointerWatch.buttonsDown) {
        guard window.isVisible || options.harness else { return }
        lastPointer = (at, buttonsDown)
        let content = contentFrame
        let out = core.moved(at, content: content, buttonsDown: buttonsDown, now: Diagnostics.now())
        setIgnoring(out.pass)
        hover(at, content: content, inside: out.inside, buttonsDown: buttonsDown)
        barAtEdge(at, buttonsDown: buttonsDown)
        switch out.push {
        case .at(let x, let y): push(PageCore.pushMessage(.pointer, x: x, y: y))
        case .left(let x, let y): push(PageCore.pushMessage(.pointerLeft, x: x, y: y))
        case nil: break
        }
    }

    // Use the same current pointer with a menu or field open as when the
    // hosted app has the keys. WebKit can coalesce its own mouse moves
    // until after the frame that could have shown the new row. Keep native
    // event delivery for clicks, drags, cursors and editing in the web view.
    private var hoverLit = false
    private var hoverPending: CGPoint?
    private var hoverSampledAt = 0.0
    private var hoverQueued = false
    private var hoverSending = false
    private var hoverSaidAt = -Double.infinity
    private var hoverLink: CADisplayLink?
    private var hoverWatchPending = false
    var hoverHz: Int {
        guard let hz = panel.screen?.maximumFramesPerSecond, hz > 0 else { return 60 }
        return hz
    }
    var hoverClockRunning: Bool { hoverLink?.isPaused == false || hoverWatchPending }
    private func hover(_ at: CGPoint, content: CGRect, inside: Bool, buttonsDown: Bool) {
        let wanted = inside && !ignoring && !isClosed && (options.harness || window.isVisible)
        if wanted {
            // Keep hover-only controls in the hit test through mouse-up. Even a one-point drag
            // can otherwise hide a pressed × and turn the click into its parent row's action.
            // The release is a fresh move, so no work is needed while the button stays down.
            if buttonsDown { return }
            hoverPending = CGPoint(x: at.x - content.minX, y: at.y - content.minY)
        } else {
            hoverPending = nil
            guard hoverLit else { return }
        }
        // Carry the actual sample time so a queued point cannot take over
        // after a press, keyboard selection or dismissal.
        hoverSampledAt = Date().timeIntervalSince1970 * 1000
        guard !hoverQueued else { return }
        hoverQueued = true
        if !hoverSending { scheduleHover() }
    }
    private func scheduleHover() {
        guard !isClosed else { return }
        // AppKit often delivers one move per refresh, with a little jitter.
        // Waiting for another tick on a move just shy of a full interval adds
        // an entire frame. Use the display link only for faster bursts.
        let hz = hoverHz
        let frame = 1 / Double(hz)
        if ProcessInfo.processInfo.systemUptime - hoverSaidAt >= frame - min(0.001, frame / 10) {
            hoverLink?.isPaused = true
            flushHover()
            return
        }
        guard hoverLink?.isPaused != false else { return }
        if hoverLink == nil {
            let link = webView.displayLink(target: self, selector: #selector(hoverTick(_:)))
            link.isPaused = true
            link.add(to: .main, forMode: .common)
            hoverLink = link
        }
        preferHoverRate(hz)
        hoverLink?.isPaused = false
        watchHover()
    }
    private func preferHoverRate(_ hz: Int) {
        let rate = Float(hz)
        hoverLink?.preferredFrameRateRange = CAFrameRateRange(minimum: min(30, rate), maximum: rate, preferred: rate)
    }
    @objc private func hoverTick(_ link: CADisplayLink) {
        guard hoverQueued, !hoverSending else { link.isPaused = true; return }
        flushHover()
    }
    // A view offscreen or being detached may stop receiving ticks. Don't strand
    // the final point or leave. At most one check outstanding per window.
    private func watchHover() {
        guard !hoverWatchPending else { return }
        hoverWatchPending = true
        let sent = hoverPushes
        let frame = 1 / Double(hoverHz)
        let delay = panel.occlusionState.contains(.visible) ? max(0.025, 2 * frame) : frame
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
            guard let self else { return }
            self.hoverWatchPending = false
            guard let link = self.hoverLink, !link.isPaused else { return }
            if sent == self.hoverPushes { self.hoverTick(link) }
            if !link.isPaused { self.watchHover() }
        }
    }
    private func flushHover() {
        hoverQueued = false
        guard !isClosed, asked else { return }
        // Crossing into the page can also happen while waiting for a frame.
        let point = !ignoring && (options.harness || window.isVisible) ? hoverPending : nil
        guard point != nil || hoverLit else { return }
        hoverLit = point != nil
        let json = point.map { PageCore.pushMessage(.hoverAt, x: Double($0.x), y: Double($0.y)) } ?? PageCore.pushMessage(.hoverAt)
        hoverSaidAt = ProcessInfo.processInfo.systemUptime
        hoverSending = true
        hoverPushes += 1
        // One message in flight. A move or a leave while the page draws a
        // theme replaces the pending point, without queuing more WebKit calls.
        webView.callAsyncJavaScript("return marginApp.receive(m, sampledAt)", arguments: ["m": json, "sampledAt": hoverSampledAt], in: nil, in: .page) { [weak self] _ in
            guard let self else { return }
            self.hoverSending = false
            if self.hoverQueued { self.scheduleHover() }
        }
    }
    private(set) var hoverPushes = 0 // where the pointer is, said to the page (the tests read it)

    // A press on the page area (the hosted window's, through the hole) or outside: a field of Margin's lets go, the
    // palette goes. A press in the page area around a smaller hosted window (window mode; on it, the app has it already)
    // gives that app the keyboard. Only while this window is on screen in the current Space (the monitor hears every
    // app's presses).
    // `number`: the press's event number (the window server's), how the pane click tap's own presses are known.
    func pressed(_ at: CGPoint, number: Int = 0) {
        // (Where it goes is the core's: page/press.rs `press_route`: a card open catches a press on the page around its
        // content; a split's press is the pane tap's to claim, else its host's, found by its rect; one host's is its own.
        // Never a press on what the page draws over the page area: a divider, a folded pane's card.)
        let onHits = slot?.hits.contains { $0.contains(at) } == true
        let here = options.harness || (window.isVisible && onCurrentSpace())
        switch core.pressRoute(at, onHits: onHits, pageArea: window.pageRect, card: cardHole, here: here) {
        case .caught:
            caughtPresses.append(at)
            if caughtPresses.count > 50 { caughtPresses.removeFirst() }
            owner?.onCaughtPress?(self, at)
        case .tapOrHost:
            if owner?.paneTapClaimed(number: number, at: at) == true {
                // (The pane click tap gave its pane's window the keys for this press: focused already, and told to the
                // session by the tap's own word, `onPaneClick`. Fronting the layout again now would flip the app in
                // front while the press goes on.)
                tapClaimedPresses += 1
            } else {
                owner?.onPagePress?(self, at)
            }
        case .host:
            owner?.onPagePress?(self, at)
        case .none:
            break
        }
        // (Kept in front by its order: a press on the hosted window raised it over this one; above it again, once the
        // window server has done that.)
        if mechanism == .order, hosted != nil { DispatchQueue.main.async { [weak self] in self?.keepFront() } }
        guard core.pressOutside(at, inContent: contentFrame.contains(at)) else { return }
        push(PageCore.pushMessage(.pressOutside))
    }

    // (What the core decided, carried out: `ignoring` is the core's.)
    private func setIgnoring(_ on: Bool) {
        if panel.ignoresMouseEvents != on { panel.ignoresMouseEvents = on }
    }

    // ---- the keys (Margin's UI never makes the hosted app inactive) ----

    // A field of Margin's wants the keys (the page's `focus`): the panel key, the web view its first responder, Margin
    // not made the front app (a non-activating panel can be key while another app is: the hosted app keeps its active
    // look). The panel can be key ONLY then (`allowKey`): never because Margin was activated (check10's run of
    // 2026-11-17: after a press in the panel AppKit says Margin is active, `NSApp.isActive`, while the hosted app is
    // still the front app, and the panel kept the keys from then on). The web view is made first responder first: a
    // panel made key with no first responder keeps the keys itself (the old overlay's palette: its field focused, the
    // typing lost). Not shown yet (its first entry into full screen): made key once it is (`shownKeys`), never asked of
    // a panel off screen (the 13:05:34 last resort of that run).
    private func takeKeys() {
        pageIn("a field of Margin's wants the keys")
        panel.allowKey = true
        if panel.firstResponder !== webView { panel.makeFirstResponder(webView) }
        guard options.harness || (isShown && panel.isVisible) else { return }
        guard !hasKeys || !panel.isKeyWindow else { return }
        hasKeys = true
        keyAsks += 1
        Diagnostics.note("Margin's window \(id): a field of Margin's has the keys (its panel key\(appActive() ? "" : ", the app in front still the front app"))")
        guard !options.harness else { return } // (a test's panel is never made key: it would take the person's keys)
        panel.makeKey()
        // (The last resort, said: the panel still not key a moment later, so typing would go to the app under it.
        // Margin made the front app through Accessibility, which deactivates that app: never expected.)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in
            guard let self, !self.isClosed, self.isShown, self.panel.isVisible, self.pageWantsKeyboard, !self.panel.isKeyWindow else { return }
            self.lastResorts += 1
            let made = AXUIElementSetAttributeValue(AXUIElementCreateApplication(getpid()), kAXFrontmostAttribute as CFString, kCFBooleanTrue) == .success
            Diagnostics.warn("Margin's window \(self.id): its panel didn't become key for a field of Margin's (\(self.fullScreenState)): Margin made frontmost through Accessibility as a last resort (\(made ? "asked" : "refused"))")
            self.panel.makeKey()
            if self.panel.firstResponder !== self.webView { self.panel.makeFirstResponder(self.webView) }
        }
    }

    // Shown (its first entry, a show by hand): a field that asked for the keys before has them now.
    private func shownKeys() { if pageWantsKeyboard { takeKeys() } }

    // No field of Margin's has the keys: the panel can't be key, and isn't (it resigns if it is, whatever made it).
    private func letGoKeys() {
        panel.allowKey = false
        if hasKeys { keyLets += 1 }
        hasKeys = false
        if !options.harness, panel.isKeyWindow { panel.resignKey() }
    }

    // The keys to the hosted app shown, as the old overlay's `handBack` (7d7f62aa): the panel let go of them (unless a
    // field of Margin's has them), then that app activated by Margin, which yields to it first (`yieldActivation`,
    // `activate(from:)`: it is the front app already; this moves the keyboard back to its window and never deactivates
    // it), then the session's `fieldClosed` (the engine raises its window too). A field of Margin's let go, a press
    // in Margin's UI ended, an item shown, a menu item of Margin's ran, its picker or the quit prompt closed. Said the
    // first time and every 200th; each hand-back's app kept for the tests (`handBacks`).
    var hostedPid: (Int) -> pid_t? = { MarginWindowController.ownerPid($0) }
    var handBack: (pid_t) -> Void = { pid in
        guard let app = NSRunningApplication(processIdentifier: pid), !app.isTerminated else { return }
        NSApp.yieldActivation(to: app)
        app.activate(from: NSRunningApplication.current, options: [])
    }
    private(set) var handBacks: [pid_t] = []
    func keysBack(_ why: String) {
        guard let hosted, pageState == .shown else { return }
        // (A windowed app whose Desktop isn't drawn just now: made the active app, macOS would change Space for it.)
        if let backings = desktopBackings, !options.harness, !backings.documentsOnScreen { return }
        if !pageWantsKeyboard { letGoKeys() }
        keysGivenBack += 1
        if keysGivenBack == 1 || keysGivenBack % 200 == 0 { Diagnostics.note("Margin's window \(id): the keys back to the app shown: \(why) (\(keysGivenBack) so far)") }
        if let pid = hostedPid(hosted) {
            handBacks.append(pid)
            if handBacks.count > 50 { handBacks.removeFirst(handBacks.count - 50) }
            if !options.harness, desktopKeys?(pid, hosted) != true { handBack(pid) }
        }
        owner?.onFieldClosed?(self)
    }

    nonisolated static func ownerPid(_ number: Int) -> pid_t? {
        guard let n = CGWindowID(exactly: number), let list = CGWindowListCopyWindowInfo(.optionIncludingWindow, n) as? [[String: Any]] else { return nil }
        return (list.first?[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value
    }

    // Whether Margin is the front app (the menu bar's, by the workspace), never AppKit's `isActive`: a press in a
    // non-activating panel makes AppKit say active while the hosted app is still the front one (check10, 2026-11-17).
    nonisolated static func isFrontApp() -> Bool {
        NSWorkspace.shared.frontmostApplication?.processIdentifier == ProcessInfo.processInfo.processIdentifier
    }

    // A press in Margin's UI ended (the panel's). One the press tap delivered to the panel (docs/SIDEBAR-PRESS.md: an app
    // shown, no field of Margin's; known by its event number) never moved the keyboard: nothing to hand back, nothing
    // waited for. One the window server routed (no tap: Accessibility not granted, the records' layout refused,
    // `MarginSidebarTap` off; or covered there by another window) is looked at `pressSettle` later, once the page has had
    // the chance to say a field took the focus. Not if a field of Margin's has or wants the keys, or Margin is the front
    // app (its keys are its own then). A hosted app shown: the keys back to it (a routed press in a non-activating panel
    // moves the keyboard to Margin without making it the front app: a key after a click in the sidebar went to Margin,
    // check10 k1, 2026-11-17, and 2026-11-08 before). Nothing hosted, nothing opening (its launcher): Margin is made the
    // front app, as a press in its own window always made it (there's no app whose look it could take away).
    // `at`: where, top left in the panel's content; `number`: the press's event number (its release's is the same). A
    // press on its card (`elsewhere`: its item in another Margin window) takes the item back here, as this window
    // brought in front does: on another display the window can be the one in use without ever becoming key (its panel
    // never does for a press), and the card says "Click to show it here".
    static let pressSettle: TimeInterval = 0.08
    private var pressGeneration = 0
    private(set) var deliveredPresses = 0 // presses the tap delivered to the panel: no hand-back (the tests and the dev hook read it)
    func pressEnded(at p: CGPoint, number: Int = 0) {
        let at = CGPoint(x: contentFrame.minX + p.x, y: contentFrame.minY + p.y)
        if !isClosed, pageState == .elsewhere, let page = window.pageRect, page.contains(at) { owner?.cardPressed(self) }
        if owner?.panelTapClaimed(number: number) == true { deliveredPresses += 1; return }
        guard !options.harness else { return afterPress() } // (a test's clock: at once)
        let generation = pressGeneration
        let target = hosted
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.pressSettle) { [weak self] in
            guard let self, self.pressGeneration == generation, self.hosted == target, self.onCurrentSpace() else { return }
            self.afterPress()
        }
    }

    func afterPress() {
        guard !isClosed, !pageWantsKeyboard, !appActive() else { return }
        if hosted != nil, pageState == .shown { return keysBack("a press in Margin's UI ended") }
        if !hosting, loadingLabel == nil, showingLabel == nil, pageState == .empty { activate("a press in its launcher, nothing hosted") }
    }

    // ---- macOS's menu bar: the keys back once it's up again ----

    // Margin owns its full-screen Space, and macOS's own menu bar makes the Space's owner the active app as it comes down
    // there (the window server's rule: only an app with a Dock icon can be a full-screen Space's owner, and the hosted
    // apps have none; docs/PRIVATE-APIS.md "Considered, not used"). So the app Margin hosts loses the keyboard while the
    // bar is down. Margin made active while the pointer is at the display's top edge, an app shown and no field of
    // Margin's wanting the keys: the bar did it. Looked at 10 times a second until the bar is up again (the pointer out
    // of the top band, no button down, no menu open, no Control Center, Notification Center or menu-bar panel open, a
    // status item's menu included) for `barUpFor`, then the keys back to the app shown (`keysBack`, as after a press in
    // Margin's UI). Given up when another app comes in front (the person clicked it), a field of Margin's takes the keys
    // (a menu item opened the palette), nothing is shown, or after `barWatchMost`. (Decided by Tirth, 2026-11-19, after
    // the ownerless Space was tried and kept off this branch: feat/ownerless-space, DECISIONS.md.)
    nonisolated static let barBand: CGFloat = 40 // points from the display's top: the menu bar and the pointer pushing at it
    nonisolated static let barUpFor: TimeInterval = 0.4
    nonisolated static let barWatchMost: TimeInterval = 120
    private var barWatch: Timer?
    private(set) var barHandBacks = 0 // the keys given back after the bar went up (the tests read it)

    // The decision, on its own (tests/margin-window-tests.swift): Margin just made active, by macOS's menu bar?
    nonisolated static func madeActiveByBar(fullScreen: Bool, appShown: Bool, fieldWantsKeys: Bool, pointer: CGPoint, screen: CGRect) -> Bool {
        fullScreen && appShown && !fieldWantsKeys && pointer.y >= screen.maxY - barBand && pointer.x >= screen.minX && pointer.x <= screen.maxX
    }
    // ...and is the bar still down (the pointer at the top, a button held, a menu or a panel open)?
    nonisolated static func barDown(pointer: CGPoint, screen: CGRect, buttons: Int, menus: Int, panels: Bool) -> Bool {
        pointer.y >= screen.maxY - barBand || buttons != 0 || menus > 0 || panels
    }

    // A panel the menu bar opened, on screen: Control Center's (Wi-Fi, Bluetooth, the battery…), Notification Center's (the
    // clock), or any menu (a status item's own, an app's: the menu level). Read from the window server's on-screen list.
    nonisolated static func barPanelsOpen() -> Bool {
        let menuLevel = Int(CGWindowLevelForKey(.popUpMenuWindow))
        let list = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []
        return list.contains { d in
            let layer = d[kCGWindowLayer as String] as? Int ?? 0
            let owner = d[kCGWindowOwnerName as String] as? String ?? ""
            guard layer == menuLevel || owner == "Control Center" || owner == "Notification Center" || owner == "NotificationCenter",
                  let b = d[kCGWindowBounds as String] as? [String: Any], let r = CGRect(dictionaryRepresentation: b as CFDictionary) else { return false }
            return r.height > 40
        }
    }

    // Margin became active (MarginWindows): watched if the bar did it.
    func becameActive() {
        guard !options.harness, window.isOnActiveSpace, let screen = window.screen ?? NSScreen.main,
              Self.madeActiveByBar(fullScreen: isFullScreen, appShown: hosted != nil && pageState == .shown, fieldWantsKeys: pageWantsKeyboard,
                                   pointer: NSEvent.mouseLocation, screen: screen.frame) else { return }
        watchBar(screen: screen)
    }

    private func watchBar(screen: NSScreen) {
        guard barWatch == nil else { return }
        Diagnostics.note("Margin's window \(id): made active by macOS's menu bar: the keys go back to the app shown once the bar is up again")
        let started = Date()
        var upSince: Date?
        let t = Timer(timeInterval: 0.1, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                func stop() { self.barWatch?.invalidate(); self.barWatch = nil }
                guard !self.isClosed, self.appActive(), self.hosted != nil, self.pageState == .shown, !self.pageWantsKeyboard,
                      Date().timeIntervalSince(started) < Self.barWatchMost else { return stop() }
                if Self.barDown(pointer: NSEvent.mouseLocation, screen: screen.frame, buttons: NSEvent.pressedMouseButtons,
                                menus: self.owner?.menusTracking ?? 0, panels: Self.barPanelsOpen()) { upSince = nil; return }
                if let u = upSince {
                    guard Date().timeIntervalSince(u) >= Self.barUpFor else { return }
                    stop()
                    self.barHandBacks += 1
                    self.keysBack("macOS's menu bar went up again")
                } else { upSince = Date() }
            }
        }
        RunLoop.main.add(t, forMode: .common)
        barWatch = t
    }

    // ---- macOS's menu bar over an app with a Dock icon ----

    // An app shown with a Dock icon (one that goes full screen only with it: the hosting core's docked.rs; one the person
    // opened) is its Space's front app, not Margin, so macOS shows the bar of an app that registered none (Margin starts
    // hosted apps with `-NSMenuEnableMenuBarAgent NO`): nothing comes down at the top edge (MenuBarAgent, 2026-11-28:
    // `frontApp=Music appState=missing mode=nil`, its top edge not tracked). Margin's bar for every app (Tirth): with the
    // pointer at the display's top edge, such an app shown, no button held, no field of Margin's wanting the keys and
    // Margin not in front already, Margin is made the active app: its Space's front app again, so macOS brings Margin's
    // bar down as for any other app, and the watch above gives the keys back once the bar is up (`becameActive`). Once
    // per visit to the top: again only after the pointer has left the band.
    // Decided by who owns macOS's menu bar, not by the app shown (2026-11-29): an app with no Dock icon in front (Safari
    // as Margin starts it) leaves the bar with the last app with one made active, Music after a split of Reminders and
    // Music on the real Mac, whose own bar Margin turned off: the top edge showed nothing over a split of Safari's. The bar
    // not Margin's: taken; Margin's: macOS brings it down itself. Unread: the app shown's Dock icon, as before.
    nonisolated static let barEdge: CGFloat = 2 // points from the display's top: the pointer pushing at the edge
    // The decision, on its own (tests/margin-window-tests.swift). Top-left coordinates (the pointer watch's).
    nonisolated static func takesBarAtEdge(fullScreen: Bool, appShown: Bool, barElsewhere: Bool, fieldWantsKeys: Bool, marginFront: Bool,
                                           buttonsDown: Bool, pointer: CGPoint, screen: CGRect) -> Bool {
        fullScreen && appShown && barElsewhere && !fieldWantsKeys && !marginFront && !buttonsDown
            && pointer.y >= screen.minY && pointer.y <= screen.minY + barEdge && pointer.x >= screen.minX && pointer.x <= screen.maxX
    }
    // Whether an app has a Dock icon (a regular one).
    var isDockApp: (pid_t) -> Bool = { NSRunningApplication(processIdentifier: $0)?.activationPolicy == .regular }
    // The app owning macOS's menu bar now (its pid; nil: unread), read only at the top edge.
    var menuBarOwner: () -> pid_t? = { NSWorkspace.shared.menuBarOwningApplication?.processIdentifier }
    private var barTaken = false
    private(set) var barTakes = 0 // the bar taken at the top edge (the tests read it)
    private func barAtEdge(_ at: CGPoint, buttonsDown: Bool) {
        guard isFullScreen, options.harness || window.isOnActiveSpace, let frame = (window.screen ?? NSScreen.main)?.frame else { return }
        let screen = ScreenGeometry.appKitRect(frame) // (top left, as the pointer watch's points)
        // (Out of the band: armed again. In it: the window's app read only now, never per move elsewhere.)
        guard at.y <= screen.minY + Self.barBand, at.x >= screen.minX, at.x <= screen.maxX else { barTaken = false; return }
        guard !barTaken, let hosted, pageState == .shown, let pid = hostedPid(hosted) else { return }
        let elsewhere = menuBarOwner().map { $0 != ProcessInfo.processInfo.processIdentifier } ?? isDockApp(pid)
        guard Self.takesBarAtEdge(fullScreen: isFullScreen, appShown: true, barElsewhere: elsewhere, fieldWantsKeys: pageWantsKeyboard,
                                  marginFront: appActive(), buttonsDown: buttonsDown, pointer: at, screen: screen) else { return }
        barTaken = true
        barTakes += 1
        // (The window server's front process, as a click would make it: AppKit's own activation is refused here, Margin
        // not being the active app, seen on screen 2026-11-28; it's the fallback. MenuBarAgent then brings Margin's bar
        // down at the pointer's next move, as a hand pushing at the edge makes.)
        let why = "the pointer at the top edge, macOS's menu bar another app's: macOS brings Margin's menu bar down (the keys back to the app shown once the bar is up)"
        activations.append(why)
        if activations.count > 50 { activations.removeFirst(activations.count - 50) }
        guard !options.harness else { return }
        if owner?.takeFront(window.windowNumber) == true {
            Diagnostics.note("Margin's window \(id): Margin made the front app: \(why)")
        } else {
            activate(why + " (AppKit's activation: the window server's not taken)")
            activations.removeLast() // (counted once)
        }
    }

    // Margin's own menu item run while it's the front app (clicked from its Dock icon, ⌘-Tab): the app shown gets
    // the activation back (a field the item opened takes the keys from the panel without it).
    func menuItemRan() {
        guard appActive(), hosted != nil, pageState == .shown else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.pressSettle) { [weak self] in
            guard let self, self.appActive() else { return }
            self.keysBack("a menu item of Margin's ran")
        }
    }

    // ---- the window ----

    private var drawsFullScreen: Bool { isFullScreen || enteringFirst }
    var mode: String { drawsFullScreen ? "fullscreen" : "windowed" }
    // (The core's: page/push.rs `windows_list`.)
    var windowsJSON: String { PageCore.windowsList(window: id, fullScreen: drawsFullScreen, focused: window.isKeyWindow || panel.isKeyWindow) }

    func fullScreenChanged(_ on: Bool) {
        guard on != isFullScreen else { return }
        if !on { restoreSplitInterface() }
        isFullScreen = on
        Diagnostics.note("Margin's window \(id): \(on ? "in full screen (its own Space)" : "windowed")")
        // (In full screen the base never takes the mouse: everything that does is the panel's. Windowed, its buttons.)
        window.ignoresMouseEvents = on
        if !on, hosting { owner?.onLeftFullScreen?(self) } // (hosting needs its own Space: HostedSession.swift)
        push(#"{"type":"windows","list":"# + windowsJSON + "}")
        updatePage()
        placeButtons()
        keepFront()
        if on {
            askedUnseen = false
            retryTimer?.invalidate()
            retryTimer = nil
            retry.entered()
            waitingSaid = nil
            if enteringFirst, panel.parent !== window || !panel.isVisible { revealMark = nil }
            attachPanel("in full screen")
            if enteringFirst {
                if let mark = revealMark {
                    if isReady, atLaunchSize, mark == core.drawnMark, core.drawnThrough(mark) {
                        StartTrace.mark("its first full-screen layout drawn during the slide")
                    } else {
                        revealMark = nil
                    }
                }
                enteringFirst = false
                revealing = true
                revealIfDrawn()
                // (Never left unseen: shown by `showWithin` after it's in, drawn or not, said.)
                DispatchQueue.main.asyncAfter(deadline: .now() + options.showWithin) { [weak self] in
                    guard let self, self.revealing, !self.isClosed else { return }
                    Diagnostics.warn("Margin's window \(self.id): in full screen, its page not drawn at its size within \(self.options.showWithin) s: shown as it is")
                    self.reveal()
                }
            }
            shownKeys()
            owner?.onEnteredFullScreen?(self)
        } else if options.alwaysFullScreen, !isClosed {
            // macOS took it out anyway (the green button, Mission Control): straight back in.
            backIntoFullScreen += 1
            Diagnostics.note("Margin's window \(id): out of full screen by macOS (it's always full screen): back into it")
            if options.harness { return fullScreenChanged(true) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
                guard let self, !self.isFullScreen, !self.isClosed else { return }
                self.firstAsked = true
                self.tryFullScreen("out of full screen by macOS")
            }
        }
    }

    // AppKit's toggle into full screen, unless it's in, on its way in (AppKit said so in the last 2 s, or its style
    // has it: MarginWindow refuses the toggle then anyway) or closed. A test's window: its stand-in's answer.
    @discardableResult
    private func enterFullScreen() -> Bool {
        guard !isFullScreen, !isClosed, !window.styleMask.contains(.fullScreen) else { return false }
        if let at = willEnterAt, Date().timeIntervalSince(at) < 2 { return false }
        fullScreenAsks += 1
        if options.harness {
            if options.harnessEnters?() ?? true { fullScreenChanged(true) }
            return true
        }
        window.toggleFullScreen(nil)
        return true
    }

    // Whether macOS would take the toggle now: Margin the active app, its window on screen in the current Space. (Opened
    // while another app's full-screen Space is current, the window is on a Desktop macOS hasn't switched to yet: asked
    // then, it's refused, `windowDidFailToEnterFullScreen`.) A test's window: its stand-in's answer.
    var canAskFullScreen: Bool {
        if options.harness { return options.harnessReady?() ?? true }
        return NSApp.isActive && window.isVisible && window.isOnActiveSpace
    }

    // Always full screen and not in: asked now if macOS would take it, at every event that can make it so and at a look
    // of its own (`lookAgain`), until it's in. Not yet takeable: Margin and its window brought forward (`bringForward`:
    // macOS then shows the Space the window is on; 0.8 s apart, three times at most, each said: after that it only
    // waits, never taking the keys again and again from the app the person went on in), nothing asked. Never before
    // its first ask, nor while it's on its way in.
    func tryFullScreen(_ why: String) {
        guard options.alwaysFullScreen, firstAsked, !isFullScreen, !isClosed else { return }
        // (Its first ask made before it was ordered in: left to arrive, nothing brought forward or ordered in, until the
        // first look or macOS failing it says it wasn't taken: `unseenAskNotTaken`.)
        if askedUnseen { return lookAgain() }
        let entering = window.styleMask.contains(.fullScreen) || willEnterAt.map { Date().timeIntervalSince($0) < 2 } == true
        let ready = canAskFullScreen
        let since = lastAskAt.map { Date().timeIntervalSince($0) } ?? .infinity
        if retry.shouldAsk(inFullScreen: isFullScreen, entering: entering, closed: isClosed, firstAsked: firstAsked, ready: ready, sinceLastAsk: since) {
            // (Takeable after a wait: its looks from the shortest delay again, so an ask macOS still refuses is made again soon.)
            if waitingSaid != nil {
                retry.takeable()
                retryTimer?.invalidate()
                retryTimer = nil
            }
            waitingSaid = nil
            if fullScreenAsks > 0 {
                fullScreenRetries += 1
                Diagnostics.note("Margin's window \(id): not in full screen (\(fullScreenState)): asked again (\(why))")
            }
            lastAskAt = Date()
            enterFullScreen()
        } else if !entering, !ready {
            fullScreenWaits += 1
            let state = fullScreenState
            if state != waitingSaid {
                waitingSaid = state
                Diagnostics.note("Margin's window \(id): full screen not asked yet (macOS takes it only with Margin active and its window on the current Space: \(state)): waiting (\(why))")
            }
            if let way = retry.forward(sinceLast: lastForwardAt.map { Date().timeIntervalSince($0) } ?? .infinity) {
                lastForwardAt = Date()
                fullScreenForwards += 1
                forwardWays.append(way)
                Diagnostics.note("Margin's window \(id): Margin was opened and isn't in front (\(state)): brought forward \(way.rawValue) (\(retry.forwards) of \(FullScreenRetry.forwardsMax))")
                if !options.harness { bringForward(way) }
            }
        }
        lookAgain()
    }

    // Margin, just opened by the person, brought in front. Its own activation first (macOS 14 and later may not honour
    // it for an app that isn't active: seen 2026-11-17, Margin opened by `open` from another app's full-screen Space
    // stayed inactive through three of them, and came forward at once when `open` named it again); then asked of
    // LaunchServices, as `open` does (a reopen of the running Margin: its window in front); then both.
    private func bringForward(_ way: FullScreenRetry.Forward) {
        if way != .launchServices {
            activate("opened and not in front: brought forward")
            NSRunningApplication.current.activate(options: [.activateAllWindows])
            window.makeKeyAndOrderFront(nil)
        }
        if way != .activation {
            let configuration = NSWorkspace.OpenConfiguration()
            configuration.activates = true
            NSWorkspace.shared.openApplication(at: Bundle.main.bundleURL, configuration: configuration) { _, error in
                if let error { Diagnostics.note("Margin: LaunchServices didn't bring Margin forward (\(error.localizedDescription))") }
            }
        }
    }

    // Still not in: looked at again after the back-off's next delay (one look pending at a time; none once it's in or closed).
    private func lookAgain() {
        guard options.alwaysFullScreen, !isFullScreen, !isClosed, retryTimer == nil else { return }
        retryTimer = Timer.scheduledTimer(withTimeInterval: retry.nextLook(), repeats: false) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                self.retryTimer = nil
                if self.askedUnseen { self.unseenAskNotTaken("not on its way in at the first look") }
                self.tryFullScreen("still not in")
            }
        }
    }

    // Its first ask, made before it was ordered in (`show`), not taken: on its way in (AppKit's will-enter, or its
    // style), it's left to arrive; else ordered in see-through, and from here asked as before (`tryFullScreen`, which
    // asks only once its window is on screen in the current Space with Margin active).
    private func unseenAskNotTaken(_ why: String) {
        guard askedUnseen, !isClosed else { return }
        let entering = window.styleMask.contains(.fullScreen) || willEnterAt.map { Date().timeIntervalSince($0) < 2 } == true
        guard !isFullScreen, !entering else { return }
        askedUnseen = false
        Diagnostics.note("Margin's window \(id): its first ask before it's ordered in wasn't taken (\(why), \(fullScreenState)): ordered in see-through and asked again")
        window.makeKeyAndOrderFront(nil)
        attachPanel("shown, see-through until it's in full screen")
    }

    // Margin became active (MarginWindows), or the current Space changed: macOS may take it now.
    func appBecameActive() { tryFullScreen("Margin active") }
    func spaceChanged() {
        restoreSplitInterface()
        followDesktop(NSWorkspace.shared.frontmostApplication?.processIdentifier)
        // (Its page out and its Space the current one: back in at once, then out again later only if it stays hidden.)
        if pageOut, onCurrentSpace() { pageIn("its Space current"); visibilityChanged("its Space current") }
        core.spaceChanged(now: now())
        tryFullScreen("the Space changed")
        if isFullScreen, !options.harness, window.isOnActiveSpace { attachPanel("the Space changed") }
        lookBack()
    }

    // Its Space shown again (back from another app's full screen by a swipe, ⌘-Tab or Mission Control): macOS makes the
    // Space's owner, Margin, the active app, never the app shown in it (it has no Dock icon), so that app looked
    // inactive and its keys were Margin's until a click (Tirth, 2026-11-20). The keys go back to it, as after macOS's
    // menu bar. Looked at `backLooks` after the change (the activation can come after it), once at most per change;
    // never while a field or menu of Margin's wants them, another window of Margin's has them (the quit prompt, a file
    // picker, a sheet), or the menu bar's own watch runs.
    nonisolated static let backLooks: [TimeInterval] = [0.15, 0.5]
    nonisolated static let openedLooks: [TimeInterval] = [0.15, 0.5, 1.5] // (opened again: the workspace can say so that late)
    nonisolated static func handsBackOnReturn(onActiveSpace: Bool, fullScreen: Bool, appShown: Bool, marginFront: Bool, fieldWantsKeys: Bool,
                                              otherWindowKey: Bool, modal: Bool, barWatched: Bool) -> Bool {
        onActiveSpace && fullScreen && appShown && marginFront && !fieldWantsKeys && !otherWindowKey && !modal && !barWatched
    }
    private var backLook = 0 // the Space change being looked at (a newer one replaces it)
    private(set) var returnHandBacks = 0 // the keys given back as its Space was shown again (the tests read it)
    private func lookBack(windowed: Bool = false, looks: [TimeInterval] = MarginWindowController.backLooks) {
        // (A windowed app: looked at once its Desktop is drawn beneath again, `desktopShownAgain`; the Space changes said
        // for that drawing never take that look's place.)
        guard desktopBackings == nil || windowed else { return }
        backLook += 1
        let look = backLook
        for delay in looks {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                guard let self, self.backLook == look, self.desktopBackings == nil || windowed, !self.isClosed else { return }
                let key = NSApp.keyWindow
                guard Self.handsBackOnReturn(onActiveSpace: self.options.harness || self.window.isOnActiveSpace, fullScreen: self.isFullScreen,
                                             appShown: self.hosted != nil && self.pageState == .shown,
                                             marginFront: self.appActive() || self.desktopBackings?.marginInFront == true,
                                             fieldWantsKeys: self.pageWantsKeyboard, otherWindowKey: key != nil && key !== self.window && key !== self.panel,
                                             modal: NSApp.modalWindow != nil || (self.owner?.menusTracking ?? 0) > 0, barWatched: self.barWatch != nil) else { return }
                self.backLook += 1 // (once per change)
                self.returnHandBacks += 1
                Diagnostics.note("Margin's window \(self.id): its Space shown again with Margin the active app: the keys back to the app shown (\(Int(delay * 1000)) ms after)")
                self.keysBack("its Space shown again")
            }
        }
    }

    // The window's full screen asked (⌃⌘F, the page's own ask): refused while it's in full screen and always is.
    func toggleFullScreen() {
        if options.alwaysFullScreen, isFullScreen {
            refusedExits += 1
            return Diagnostics.note("Margin's window \(id): leaving full screen refused (Margin is always full screen)")
        }
        guard !options.harness else { return fullScreenChanged(!isFullScreen) } // (a test's window never leaves its place)
        // macOS ignores the toggle for a window of an app that isn't active, or one not on the current Space (seen
        // 2026-11-15 when Margin was opened from behind another app's full screen): Margin forward and its window key
        // first, then the toggle a moment later.
        if !NSApp.isActive || !window.isKeyWindow || !window.isOnActiveSpace {
            activate("its full screen asked (macOS takes the toggle only for the active app)")
            window.makeKeyAndOrderFront(nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.window.toggleFullScreen(nil) }
            return
        }
        window.toggleFullScreen(nil)
    }

    // For the log when it doesn't happen (numbers only).
    var fullScreenState: String {
        "active \(NSApp.isActive), key \(window.isKeyWindow), on the current Space \(window.isOnActiveSpace), visible \(window.isVisible), full screen \(isFullScreen)"
    }

    // Its display changed (a monitor connected or gone, the lid closed, another resolution; or its window moved to another
    // display): the backdrop at that display's frame, its page measured again, and its page area told to the session even
    // if its rect reads the same, so the one shown is placed again for the new display: the placement carries the
    // display, and the engine lays Margin's own tile out for it (HostEngine `followDisplay`). Before (Tirth, 2026-11-25):
    // on a bigger monitor Margin's window stayed at the laptop's size, the rest of the display blank.
    // Only when its display's frame changed since it last looked (macOS says it several times for one change, the first
    // still with the old display, and for changes that leave its display as it was); another display of the same size
    // counts (the backdrop goes where it is).
    private var displaySeen: CGRect?
    func displayChanged(_ why: String) {
        if hoverLink != nil { preferHoverRate(hoverHz) }
        guard !isClosed, let d = displayFrame, d != displaySeen else { return }
        displaySeen = d // (its first look acted on too: the engine takes a display it has already as nothing)
        Diagnostics.note("Margin's window \(id): \(why) (its display \(Int(d.width))×\(Int(d.height)))")
        syncBackdrop(why)
        fitPanel(why)
        owner?.onDisplay?(self, d) // (the engine first: Margin's own tile for the new display)
        updatePage()
        if hosting { owner?.onPageRect?(self, window.pageRect) }
    }
    func windowDidChangeScreen(_ notification: Notification) { displayChanged("its window moved to another display") }
    // The panel (its web view with it) at the interface's frame when that changed with no resize of the window: hosting
    // on or off (its display's area pinned or let go), its display changed. Its page measures again at the new size.
    private func fitPanel(_ why: String) {
        guard !isClosed else { return }
        let frame = interfaceFrame
        guard panel.frame != frame else { return }
        let was = panel.frame.size
        panel.setFrame(frame, display: true)
        if pageOut, let content = panel.contentView, webView.frame != content.bounds { webView.frame = content.bounds }
        Diagnostics.note("Margin's window \(id): its page's panel fitted to \(Int(frame.width))×\(Int(frame.height)) (was \(Int(was.width))×\(Int(was.height)), \(why))")
        remeasure()
    }

    func windowDidResize(_ notification: Notification) {
        if (enteringFirst || revealing) && panel.frame.size != window.frame.size { revealMark = nil }
        if panel.frame != interfaceFrame { panel.setFrame(interfaceFrame, display: true) }
        // (Out of its window, its page follows the size all the same: laid out at it when it's back.)
        if pageOut, let content = panel.contentView, webView.frame != content.bounds { webView.frame = content.bounds }
        updatePage()
        placeButtons()
    }
    func windowDidChangeOcclusionState(_ notification: Notification) {
        visibilityChanged(visible() ? "its window on screen" : "its window hidden")
        if window.occlusionState.contains(.visible) { tryFullScreen("its window on screen") }
    }

    // ---- its page out of its window while it's hidden (DECISIONS.md "Hidden Margin windows let go of their drawing") ----

    // Not visible on any display for `pageOutAfter` (another Space in front, the display asleep or locked, a window
    // over all of it), its web view is taken out of the panel: kept, its page still running (pushes reach it and its
    // state stays current), and WebKit lets go of what it drew, about 24 MB for a Retina display's whole screen (WebKit's
    // own hiding of an occluded page keeps it while another page of the same process is on screen: every Margin window's
    // is, OverlaySharedProcess). Put back as soon as the window is visible again (at the start of a Space's slide in), and
    // before anything that needs it in its window: shown, a field of Margin's wanting the keys. WebKit draws it again
    // within a frame or two (measured 2026-11-29 with Arcadia at 1512 × 982: drawn 8 ms after it was put back from 20 s
    // out, 16 ms from 4 minutes). Never taken out before its page is drawn, while a field of Margin's has the keys, or
    // while the sidebar's edge is dragged. `visible`: the window server's word, for its window or its panel (either
    // seen counts: the panel, its child, lies over all of it; each one's change heard); a test's stand-in answers its own.
    private(set) var pageOut = false
    private(set) var pageOuts = 0
    private var pageOutTimer: Timer?
    private var panelOcclusion: NSObjectProtocol?
    private var panelMotion: NSObjectProtocol?
    lazy var visible: () -> Bool = { [weak self] in
        guard let self else { return false }
        return self.window.occlusionState.contains(.visible) || self.panel.occlusionState.contains(.visible)
    }

    // Its window's visibility changed (or its page was drawn): back in at once if it's visible, out a while later if not.
    // (The rule: the core's, core/page/hidden.rs; the timer and the web view's move: this window's.)
    func visibilityChanged(_ why: String) {
        pageOutTimer?.invalidate()
        pageOutTimer = nil
        let step = SessionRules.call(["rule": "pageHidden", "visible": visible(), "out": pageOut, "closed": isClosed, "after": options.pageOutAfter ?? NSNull()])
        if step["step"] as? String == "in" { return pageIn(why) }
        guard step["step"] as? String == "later", let after = (step["after"] as? NSNumber)?.doubleValue else { return }
        pageOutTimer = Timer.scheduledTimer(withTimeInterval: after, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated { self?.takePageOut(after: after) }
        }
    }

    private func takePageOut(after: TimeInterval) {
        pageOutTimer = nil
        let due = SessionRules.call(["rule": "pageHidden", "due": true, "closed": isClosed, "out": pageOut, "ready": isReady, "visible": visible(),
                                     "hasKeys": hasKeys, "wantsKeyboard": pageWantsKeyboard, "resizing": pageResizing])
        guard due["takeOut"] as? Bool == true, !pageLent else { return }
        cover.endNow()
        webView.removeFromSuperview()
        pageOut = true
        pageOuts += 1
        Diagnostics.note("Margin's window \(id): hidden \(Int(after)) s, its page out of its window (its drawing let go)")
    }

    // Its page back in its window, at its size, over the ground and the catch fill as it was. Nothing if it's in.
    func pageIn(_ why: String) {
        pageOutTimer?.invalidate()
        pageOutTimer = nil
        guard pageOut, !isClosed, let content = panel.contentView else { return }
        webView.frame = content.bounds
        content.addSubview(webView)
        pageOut = false
        Diagnostics.note("Margin's window \(id): its page back in its window (\(why))")
    }

    // ---- its page lent to the screen's cover (ScreenCover.swift) ----

    // While the screen's cover is up over this window, its page (the web view itself, moved, never drawn or loaded again)
    // is on the cover, at the same place on the screen: the theme's loader goes on moving while macOS changes Space under
    // the cover. Given back as the cover goes (`pageBack`), and when the window closes.
    private(set) var pageLent = false
    private(set) var pageLends = 0
    // Whether the page lent has drawn on the cover since (nil: nothing to wait for): its state pushed again with a number
    // as it's lent, answered once WebKit has drawn it there. Until then the cover isn't let show the screen (HostEngine
    // `holdCover`): moved, a web view draws nothing for a frame or more, and the window it left shows its bare ground
    // (one white frame over the whole screen at an app's first open, the real screen 2026-12-20).
    private(set) var lentDrawn: (() -> Bool)?
    // Lent into `view`, a view of a panel at `frame` on the screen (AppKit's): whether it was.
    func lendPage(to view: NSView, frame: CGRect) -> Bool {
        guard !isClosed, !pageLent, !pageOut, isReady, let content = panel.contentView, webView.superview === content else { return false }
        let at = MarginWindowGeometry.lentFrame(panel: panel.frame, in: frame)
        guard at.size == content.bounds.size else { return false }
        pageLent = true
        pageLends += 1
        webView.frame = at
        view.addSubview(webView)
        Diagnostics.note("Margin's window \(id): its page lent to the screen's cover (at \(Int(at.minX)),\(Int(at.minY)) \(Int(at.width))×\(Int(at.height)))")
        let before = core.drawnMark
        pushLayout(pageStateJSON)
        let mark = core.drawnMark
        lentDrawn = mark > before ? { [weak self] in self.map { $0.isClosed || !$0.pageLent || $0.core.drawnThrough(mark) } ?? true } : nil
        return true
    }
    // Its page back in its window from the cover, at its size, on top as it was. Nothing if it isn't lent. Its state
    // pushed again with a number: the answer says whether the page has drawn it in its window since (nil: no wait).
    @discardableResult
    func pageBack(_ why: String) -> (() -> Bool)? {
        guard pageLent else { return nil }
        pageLent = false
        lentDrawn = nil
        guard !isClosed, let content = panel.contentView else { webView.removeFromSuperview(); return nil }
        webView.frame = content.bounds
        content.addSubview(webView)
        if desktopBackings != nil { updateHole() }
        Diagnostics.note("Margin's window \(id): its page back in its window from the screen's cover (\(why))")
        let before = core.drawnMark
        pushLayout(pageStateJSON)
        let mark = core.drawnMark
        guard mark > before else { return nil }
        return { [weak self] in self.map { $0.isClosed || $0.core.drawnThrough(mark) } ?? true }
    }
    func windowDidMove(_ notification: Notification) { if panel.frame != interfaceFrame { panel.setFrame(interfaceFrame, display: false) }; updatePage() }
    func windowWillEnterFullScreen(_ notification: Notification) {
        if enteringFirst { window.hideLaunchButtons() }
        willEnterAt = Date()
        StartTrace.mark("macOS's slide begins (will enter full screen)")
        if enteringFirst { owner?.onFirstEntry?(self) }
    }
    func windowDidEnterFullScreen(_ notification: Notification) { willEnterAt = nil; StartTrace.mark("its window in full screen"); fullScreenChanged(true) }
    func windowDidFailToEnterFullScreen(_ window: NSWindow) {
        willEnterAt = nil
        Diagnostics.warn("Margin's window \(id): macOS didn't take it to full screen (\(fullScreenState)): asked again")
        unseenAskNotTaken("macOS failed it")
        lookAgain()
    }
    // About to leave full screen while hosting: the one shown parked first, while it's still in this window's Space.
    func windowWillExitFullScreen(_ notification: Notification) { if hosting { owner?.onLeavingFullScreen?(self) } }
    func windowDidExitFullScreen(_ notification: Notification) { willEnterAt = nil; fullScreenChanged(false); attachPanel("out of full screen") }
    func windowDidBecomeKey(_ notification: Notification) {
        owner?.becameKey(self); keepFront(); placeButtons()
        tryFullScreen("its window key")
    }
    func windowDidBecomeMain(_ notification: Notification) { keepFront(); tryFullScreen("its window main") }
    func windowDidResignKey(_ notification: Notification) { placeButtons() }
    func windowWillClose(_ notification: Notification) { owner?.closed(self) }

    // Closed by its close button (or Close Window) while it hosts: only this window goes, Margin keeps running, the
    // apps and pages it showed stay open (tabs of their spaces, not of a window). The one shown is parked first, while
    // this window's Space is still there (never left on a Desktop or in a Space macOS takes down), then the window
    // closes; held `closeWait` at most (closed anyway then: the session parks it once it can).
    // Not hosting, a window whose Space holds members of its own (parked apps of its group: HostEngine
    // `releaseGroup`) is held too, while they're given back: `closeHold` the extra time it may take.
    private(set) var closeHeld = false
    // On the Space shown as its close began (its Space can be gone by the time it closes): `MarginWindows.closed`.
    private(set) var closedWhereLooked = false
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if !closeHeld { closedWhereLooked = window.isOnActiveSpace }
        let extra = owner?.closeHold?(self)
        guard hosting || extra != nil, let hold = owner?.onClosing else { return true }
        if closeHeld { return false } // (pressed again while held: it closes once that's done)
        closeHeld = true
        var done = false
        let finish: () -> Void = { [weak self] in
            guard !done, let self, !self.isClosed else { return }
            done = true
            self.window.close()
        }
        Diagnostics.note("Margin's window \(id): closing \(hosting ? "while it hosts: what it shows parked first" : "with apps parked in its Space: given back first")")
        hold(self, finish)
        DispatchQueue.main.asyncAfter(deadline: .now() + options.closeWait + (extra ?? 0)) { finish() }
        return false
    }

    // ---- the menu's actions ----

    func run(_ action: MarginMenuAction) {
        switch action.effect {
        case .page(let json): push(json)
        case .source("closeTab") where hasTabSelection:
            // The page owns the exact selection. A late command after it changed must
            // never fall through to closing an unrelated foreground tab.
            push(#"{"type":"command","name":"close-selection"}"#)
        case .source(let type): ask(type, [:])
        case .newWindow: _ = owner?.openNew(from: self)
        case .closeWindow: closeByPerson()
        }
    }

    // Closed as its close button closes it: held while what it hosts is parked and its Space's apps given back
    // (`windowShouldClose`), closed at once with nothing to hold.
    func closeByPerson() {
        Diagnostics.note("Margin's window \(id): Close Window")
        if windowShouldClose(window) { window.close() }
    }

    // ---- the page ----

    // A push that changes what the page area shows (its card's state, the hosted windows' frames, the page hosted or
    // sliding, the panes' minimums, a pane's loader or failure): numbered (`{"seq":n,…}`, core page/drawn.rs), its page
    // saying once it drew it (`drawn`), which a switch's freeze waits for (HostEngine `untilDrawn`). Not said: no number.
    func pushLayout(_ json: String) {
        guard asked else { return }
        push(core.tagPush(json) ?? json)
    }
    // During a handoff the base window can still be ordered in on the old
    // Space. Only the panel containing WebKit can supply the two frames the
    // layout acknowledgement needs. Keep its mark pending while occluded.
    lazy var panelCanDraw: (MarginPanel) -> Bool = { [harness = options.harness] panel in
        harness || (panel.isVisible && panel.isOnActiveSpace && panel.occlusionState.contains(.visible))
    }

    func layoutMark() -> Int? {
        guard asked, isReady, !isClosed, !pageOut, webView.window === panel || pageLent else { return nil }
        let mark = core.drawnMark
        guard mark > 0, !core.drawnThrough(mark) else { return nil }
        // (Lent to the screen's cover, it draws there, over every Space.)
        guard pageLent || panelCanDraw(panel) else {
            Diagnostics.note("Margin's window \(id): layout pending on a hidden panel (active \(panel.isOnActiveSpace), ordered \(panel.isVisible))")
            return nil
        }
        return Int(mark)
    }
    // Whether its page said it drew every layout push up to `mark` (`layoutMark`'s).
    func drawnThrough(_ mark: Int) -> Bool { mark <= 0 || core.drawnThrough(UInt64(mark)) }

    // `kept`: false for a page's picture: the tests' list of what was pushed keeps only that one was (no page content kept).
    // Picture in picture's (`pip` and its frames, `pipFrame`: margin-core session/pip.rs writes their type first) and a
    // quick window's bar's (`quickBar`: margin-core session/quick.rs) go to their own panels (PipPanel.swift,
    // QuickBar.swift), never to this window's page.
    func push(_ json: String) {
        if json.hasPrefix(#"{"type":"pip"#), let pip = owner?.pip { return pip.push(json) }
        if json.hasPrefix(#"{"type":"quickBar""#), let bars = owner?.quickBars { return bars.push(json) }
        push(json, kept: true)
    }
    // What the tests' list keeps of a push: a small one whole, as they read it (a toast, a peek, a note); a large one (a
    // state, a theme: 168 kB and 298 kB on Tirth's library) as its head, its type in it, and its size. 2026-12-06, the
    // memory pass: the list held 27 whole states, 4.9 MB of Margin's own memory, for nothing the tests read.
    nonisolated static func pushedNote(_ json: String) -> String {
        let size = json.utf8.count
        guard size > 4096 else { return json }
        return String(json.prefix(200)) + "… (\(size) bytes)"
    }
    func push(_ json: String, kept: Bool) {
        guard asked else { return } // its hello, when it asks, has this already
        pushes += 1
        pushed.append(kept ? Self.pushedNote(json) : #"{"type":"pagePicture"}"#)
        if pushed.count > 50 { pushed.removeFirst(pushed.count - 50) }
        webView.callAsyncJavaScript("marginApp.receive(m)", arguments: ["m": json], in: nil, in: .page) { result in
            if case .failure(let error) = result { Diagnostics.warn("push into Margin's window failed: \(error.localizedDescription)") }
        }
    }

    // The space's own light or dark (M2.9 step 3, docs/SPACE-BACKGROUNDS.md Part B §3): this window's web view draws
    // in it, so the theme does (WebKit takes a web view's appearance as the page's `prefers-color-scheme` and
    // `light-dark()`, its system appearance on or off: space-appearance-tests.swift); nil, the window's (the system's).
    // Only Margin's own page: the hosted windows, Safari's pages among them, keep theirs. Set before the state that
    // shows the space is pushed (both go to the page in order), so its background and its theme change together.
    func followAppearance() {
        guard let owner else { return }
        let name: NSAppearance.Name? = owner.source.spaceAppearance(window: id).map { $0 == .dark ? .darkAqua : .aqua }
        guard webView.appearance?.name != name else { return }
        webView.appearance = name.flatMap { NSAppearance(named: $0) }
    }

    // The source's state changed: drawn again; its theme too, if that changed (another theme chosen, or this window
    // showing a space with another theme), and its light or dark first.
    func stateChanged() {
        guard asked, let owner else { return }
        followAppearance()
        saySystemAppearance()
        let state = owner.source.stateText()
        // (Numbered as a layout push: it draws the row in front and the layout of what's picked, which a pick's hold of
        // the screen waits for, margin-core session/screen.rs.)
        push(#"{"seq":"# + String(core.drawnTag()) + #","type":"state","state":"# + state + #","windows":"# + windowsJSON + "}")
        if let theme = owner.theme(id, owner.source.spaceTheme(window: id)), theme != themeSent {
            themeSent = theme
            push(#"{"type":"theme","theme":"# + theme + "}")
        }
    }

    // A stored theme changed under the same id (a linked folder's theme stored again, docs/THEME-STORE.md §1): drawn
    // again if it's the one this window draws.
    func themeStored() {
        guard asked, let owner, let theme = owner.theme(id, owner.source.spaceTheme(window: id)), theme != themeSent else { return }
        themeSent = theme
        push(#"{"type":"theme","theme":"# + theme + "}")
    }

    @discardableResult func ask(_ type: String, _ payload: JSONObject) -> JSONObject? {
        var payload = payload
        if payload["windowId"] == nil { payload["windowId"] = id }
        asks.append(type)
        return owner?.source.perform(type, payload)
    }

    func pageHello() -> String {
        hasTabSelection = false
        asked = true
        // (Its page's script runs: its first entry into full screen asked now, after this answer, so the slide comes while
        // the page draws: `enterFirst`.)
        if !firstAsked, !options.harness { DispatchQueue.main.async { [weak self] in self?.enterFirst("its page's script runs") } }
        clearDividerPreview()
        sidebarResizing(false) // (a page loaded again mid-drag never says it's over)
        guard let owner else { return "null" }
        followAppearance() // (before the page draws anything: its first frame is in the space's light or dark)
        // (The facts this window reads, in the order the Swift read them; the hello itself the core's: its fields, their
        // order, the card's state and words, core/page/hello.rs.)
        let state = owner.source.stateText()
        let windows = windowsJSON, themes = owner.themes(), apps = owner.apps()
        let theme = owner.theme(id, owner.source.spaceTheme(window: id))
        themeSent = theme
        hostedFrameSent = hostedFrameJSON
        panesCoverSent = core.panesCoverMessage // (in the hello: the core's, `panesCover`)
        // (Not in the hello: said once it's answered, the page up to take it.)
        groundHolesSent = nil
        DispatchQueue.main.async { [weak self] in self?.sayGroundHoles() }
        systemAppearanceSent = nil
        DispatchQueue.main.async { [weak self] in self?.saySystemAppearance() }
        // (Every visible host's window while several are: the same as the `hostedFrames` push, kept as said.)
        let frames = hostedFramesJSON
        if !visibleHosts.isEmpty { hostedFramesSent = frames }
        return core.hello(windowId: id, pageMinimum: pageMinimum, singleSpace: options.singleSpace, texts: [
            owner.browser, mode, state, windows, themes, apps, marginPage, paneMinimumsJSON, appMinimumsJSON, paneLoadingJSON,
            elsewherePicture, hostedFrameSent, frames, theme, panesUnopenedJSON,
        ])
    }

    private static let toolbarAX = SafariChromeAX()
    private var toolInFlight = false
    private var toolHandoff: Int?

    // The click and the menu closing both normally raise the hosted page. A
    // native tool takes the keyboard itself. Cancel only pending hand-backs
    // from before this request, including one scheduled on Space return.
    func pageWillSendTool(_ payload: JSONObject) {
        guard let hosted, pageState == .shown, let action = payload["action"] as? String,
              let tool = SafariTool(action, id: payload["id"] as? String), tool != .extensions else { return }
        pressGeneration &+= 1
        backLook += 1
        toolHandoff = pageWantsKeyboard ? hosted : nil
    }

    // Bind the request to the actual sender, the current item and its profile's focused Safari window,
    // including a split's secondary pane. Never copy a card thumbnail or send image bytes into theme DOM.
    private func pageTool(_ payload: JSONObject) async -> JSONObject {
        let unavailable: JSONObject = ["ok": true, "result": false]
        guard !toolInFlight, let session = (owner?.source as? LibraryWindowSource)?.session,
              let tab = int(payload["tabId"]), let item = session.item(ofTab: tab),
              let open = session.open[item], let profile = open.profile, open.host.raw.hasPrefix("safari:"),
              let action = payload["action"] as? String, let url = payload["url"] as? String,
              let address = URL(string: url), ["http", "https"].contains(address.scheme?.lowercased() ?? ""),
              let host = address.host, !host.isEmpty, let number = session.engine.shownWindow else { return unavailable }
        func current() -> Bool {
            !isClosed && isShown && hosting && pageState == .shown && session.hostingWindow == id &&
            session.shown[id] == item && session.open[item] == open && session.engine.shown == open.host &&
            session.engine.shownWindow == number && session.library.address(ofItem: item) == url
        }
        guard current() else { return unavailable }
        toolInFlight = true
        defer { toolInFlight = false }
        if action == "screenshot" {
            guard let window = session.safariWindows[SafariKey(profile, open.host.safariRole)],
                  let tabId = session.safariTabs[item] else { return unavailable }
            let answer = await session.links.request(profile: profile, "hostPicture", [
                "windowId": window, "itemId": item, "tabId": tabId, "url": url, "screenshot": true
            ])
            guard answer.error == nil, let result = answer.result, result["screenshot"] as? Bool == true,
                  let data = result["data"] as? String, current(), session.safariTabs[item] == tabId,
                  let image = Self.toolbarImage(data), !PrivateCalls.inTests else { return unavailable }
            let pasteboard = NSPasteboard.general
            pasteboard.clearContents()
            return ["ok": true, "result": pasteboard.writeObjects([image])]
        }
        // (Safari's windows with no toolbar (SafariBare.swift): no extension button to list or press, and reading the
        // hidden toolbar by Accessibility made Safari save it hidden into the person's own settings (the real Mac
        // 2026-12-20 00:59:10). The menu bar's tools still work.)
        guard let tool = SafariTool(action, id: payload["id"] as? String), !PrivateCalls.inTests,
              !(owner?.safariBare == true && tool.onToolbar),
              let pid = hostedPid(number), NSRunningApplication(processIdentifier: pid)?.bundleIdentifier == "com.apple.Safari",
              let buttons = await Self.toolbarAX.toolbar(pid: pid, window: number, host: host, tool: tool), current() else { return unavailable }
        if tool == .extensions {
            return ["ok": true, "result": buttons.map { ["id": $0.id, "name": $0.name] }]
        }
        return ["ok": true, "result": true]
    }

    static func toolbarImage(_ text: String) -> NSPasteboardItem? {
        guard text.utf8.count <= 16 * 1024 * 1024,
              let prefix = ["data:image/jpeg;base64,", "data:image/png;base64,"].first(where: { text.hasPrefix($0) }),
              let bytes = Data(base64Encoded: String(text.dropFirst(prefix.count))),
              let source = CGImageSourceCreateWithData(bytes as CFData, nil), CGImageSourceGetCount(source) == 1,
              CGImageSourceGetStatus(source) == .statusComplete,
              let type = CGImageSourceGetType(source) as String?, type == (prefix.contains("png") ? "public.png" : "public.jpeg") else { return nil }
        let item = NSPasteboardItem()
        return item.setData(bytes, forType: NSPasteboard.PasteboardType(type)) ? item : nil
    }

    // The panel owns the path. The page only supplies an initial name and one of two export formats.
    private let workspace = Workspace()
    private var easelPanelOpen = false
    private func easelFile(_ type: String, _ payload: JSONObject) async throws -> JSONObject {
        guard !easelPanelOpen else { return ["ok": false, "error": "A file panel is already open"] }
        easelPanelOpen = true
        defer { easelPanelOpen = false }
        let pick = type == "easel.picture"
        let format = payload["format"] as? String
        let panel: NSSavePanel
        if pick {
            let open = NSOpenPanel()
            open.title = "Add an Image to the Easel"
            open.allowedContentTypes = [.jpeg, .png, .webP]
            open.canChooseDirectories = false
            open.allowsMultipleSelection = false
            panel = open
        } else {
            guard format == "png" || format == "html" else { return ["ok": false, "error": "Unknown export format"] }
            let save = NSSavePanel()
            save.allowedContentTypes = format == "png" ? [.png] : [.html]
            let name = String((payload["name"] as? String ?? "Easel").prefix(100)).replacingOccurrences(of: "/", with: "-")
            save.nameFieldStringValue = name + (format == "png" ? ".png" : ".html")
            panel = save
        }
        panel.collectionBehavior = [.fullScreenAuxiliary, .moveToActiveSpace]
        NSApp.activate()
        let answer = await withCheckedContinuation { done in panel.begin { done.resume(returning: $0) } }
        guard answer == .OK, let url = panel.url else { return ["ok": true, "result": false] }
        if pick {
            let data = try await Task.detached {
                let file = try FileHandle(forReadingFrom: url)
                defer { try? file.close() }
                return try file.read(upToCount: 12 * 1024 * 1024 + 1) ?? Data()
            }.value
            guard !data.isEmpty, data.count <= 12 * 1024 * 1024 else {
                return ["ok": false, "error": "Choose a picture up to 12 MB"]
            }
            let mime = data.starts(with: [0xff, 0xd8]) ? "image/jpeg" : data.starts(with: [137, 80, 78, 71]) ? "image/png" : "image/webp"
            return ["ok": true, "result": "data:" + mime + ";base64," + data.base64EncodedString()]
        }
        guard let content = payload["content"] as? String, content.utf8.count <= 72 * 1024 * 1024 else {
            return ["ok": false, "error": "The export is too large"]
        }
        let saved = try await Task.detached {
            let data: Data
            if format == "png" {
                guard let bytes = Data(base64Encoded: content), bytes.starts(with: [137,80,78,71,13,10,26,10]) else { return false }
                data = bytes
            } else {
                guard content.hasPrefix("<!doctype html>") else { return false }
                data = Data(content.utf8)
            }
            try data.write(to: url, options: .atomic)
            return true
        }.value
        return saved ? ["ok": true, "result": true] : ["ok": false, "error": "Invalid export"]
    }

    func pageSend(type: String, payload: JSONObject) async throws -> JSONObject {
        if type == "theme.shareCSS" {
            let css = (payload["id"] as? String).flatMap { owner?.shareCSS($0) }
            return ["ok": true, "result": css ?? ""]
        }
        if type == "workspace" { return ["ok": true, "result": await workspace.request(payload)] }
        if type == "downloads" { return ["ok": true, "result": await workspace.downloads(payload)] }
        if type == "media" { return ["ok": true, "result": await workspace.media(payload)] }
        if type == "easel.picture" || type == "easel.export" { return try await easelFile(type, payload) }
        if type == "pageTool" { return await pageTool(payload) }
        // The window's own full screen (ui/actions.ts window.fullscreen's request), not the source's.
        if type == "toggleFullscreen" {
            toggleFullScreen()
            return ["ok": true, "result": true]
        }
        // A space's picture (Edit Theme Color's): the app's, not the source's.
        if type == "backgroundChoose" || type == "backgroundAdd" {
            guard let background = owner?.background else { return ["ok": false, "error": "Pictures aren’t available here."] }
            return await background(type, payload)
        }
        // A note's Allow (shared/notices.ts `safari-profile`): Safari's folder picked once, its profiles' names read.
        if type == "allowSafariProfiles" {
            SafariFolderGrant.ask(over: nil)
            return ["ok": true, "result": true]
        }
        return ask(type, payload) ?? ["ok": true, "result": true]
    }

    // A scroll event's phase change, as its page is told (nil: none worth telling: a move with the fingers down or
    // momentum under way). The momentum's start and end are told apart from the fingers' (a lift then momentum).
    nonisolated static func wheelPhaseName(phase: NSEvent.Phase, momentum: NSEvent.Phase) -> String? {
        if momentum.contains(.began) { return "momentum" }
        if momentum.contains(.ended) || momentum.contains(.cancelled) { return "momentumEnd" }
        if phase.contains(.mayBegin) { return "mayBegin" }
        if phase.contains(.began) { return "began" }
        if phase.contains(.ended) { return "ended" }
        if phase.contains(.cancelled) { return "cancelled" }
        return nil
    }
    // The device a gesture over this window's UI comes from (PointerKind.swift), told to its page as each starts, with
    // whether a trackpad that plays haptics is there and whether the system plays its interface sounds: Edit Theme
    // Color's ticks (M2.9 step 6, ui/picker/feedback.ts). The tests read what was told (the last 20).
    private(set) var pointersSaid: [String] = []
    func tellPointer(_ kind: PointerKind, haptics: Bool, uiSounds: Bool) {
        let message = PointerClassifier.message(kind, haptics: haptics, uiSounds: uiSounds)
        pointersSaid.append(message)
        if pointersSaid.count > 20 { pointersSaid.removeFirst(pointersSaid.count - 20) }
        push(message)
    }
    // The profiles' names told to its page (MarginWindows.profiles), once drawn and when they change; the tests read
    // the last told.
    private(set) var profilesSaid: String?
    func tellProfiles() {
        guard isReady, let json = owner?.profiles(), json != "null", json != profilesSaid else { return }
        profilesSaid = json
        push(#"{"type":"profiles","profiles":"# + json + "}")
    }
    private(set) var wheelPhasesSaid: [String] = [] // (the tests read them; the last 20)
    // With the event's own time (`at`, seconds since the system started, as NSEvent's `timestamp`) and the time it's told
    // (`now`, the same clock): the page places the phase among its wheel events by when it happened, never by when the
    // message came. Told as the event comes, WebKit's wheel events can come after it: the page busy at a swipe's start,
    // WebKit holds the moves back and hands them on merged after it, and a lift told first took the swipe's moves for
    // its momentum (2026-12-11, Tirth: back-to-back swipes springing back).
    // A lift's (`ended`, `cancelled`) with the fingers' moves since their touch as the page's wheel events would have
    // them (`moves`: -scrollingDeltaX, as WebKit's deltaX): their sums, their count and their last 150 ms (when, and how
    // far by then), the page's swipe deciding from them when its own came merged (WebKit merges a busy page's wheel
    // events: a short flick's few, merged into one, gave no speed and sprang back).
    func wheelPhase(_ name: String, at: TimeInterval? = nil, moves: WheelMoves? = nil) {
        wheelPhasesSaid.append(name)
        if wheelPhasesSaid.count > 20 { wheelPhasesSaid.removeFirst(wheelPhasesSaid.count - 20) }
        if let at {
            let now = ProcessInfo.processInfo.systemUptime
            let told = moves.map { m in #","dx":\#(String(format: "%.2f", m.dx)),"dy":\#(String(format: "%.2f", m.dy)),"n":\#(m.count),"tail":[\#(m.tail.map { String(format: "[%.3f,%.2f]", $0.at * 1000, $0.dx) }.joined(separator: ","))]"# } ?? ""
            push(#"{"type":"wheelPhase","phase":"\#(name)","up":\#(String(format: "%.3f", at * 1000)),"now":\#(String(format: "%.3f", now * 1000))\#(told)}"#)
        } else {
            push(#"{"type":"wheelPhase","phase":"\#(name)"}"#)
        }
    }
    // The trackpad's tick, at once (NSHapticFeedbackManager, .now): its alignment for a space swipe's detent
    // (ui/behaviors/swipe.ts, Arc's feel, as Arc does it), a split's snap and Edit Theme Color's detents; a level's
    // change for its texture (M2.9 step 6, ui/picker/feedback.ts). Only a Force Touch trackpad being touched plays it.
    private(set) var haptics = 0
    private(set) var hapticLevels = 0 // (of `haptics`, the level's changes: the tests read them)
    private func hapticTick(level: Bool) {
        haptics += 1
        if level { hapticLevels += 1 }
        guard !options.harness else { return }
        NSHapticFeedbackManager.defaultPerformer.perform(level ? .levelChange : .alignment, performanceTime: .now)
    }

    // What the page said (`op`): its body's JSON as the page sent it (`json`: Margin.app's window's page, its hello's
    // `layoutText` and `saidText`), to the core as it comes; a body as an object (a test's, an older page) made JSON
    // first (a layout's report as `geometry`). Each op read and routed by the core (core/page/said.rs), carried out here.
    // { op: 'cover' }: the old theme's picture over its page, step by step (ThemeCover.swift); the reply: whether it
    // was done (`show`: true, up, or "none", no picture now; `reveal`: grown; `underway`: the reveal under way, false if
    // none is or it went first; the others: true).
    func pageCover(_ body: JSONObject, reply: @escaping (Any) -> Void) {
        guard !isClosed, !pageOut else { cover.endNow(); return reply(body["step"] as? String == "show" ? "none" : false) }
        switch body["step"] as? String {
        case "show":
            cover.show(over: webView) { up in reply(up ? true : "none") }
        case "cut":
            cover.cut(ThemeCover.box(body["box"]))
            reply(true)
        case "reveal":
            let n = { (k: String) -> CGFloat in (body[k] as? NSNumber).map { CGFloat(truncating: $0) }.flatMap { $0.isFinite ? $0 : nil } ?? 0 }
            cover.reveal(x: n("x"), y: n("y"), r0: n("r0"), r1: n("r1"), ms: Double(n("ms")), style: body["style"] as? String, done: reply)
        case "underway":
            cover.whenUnderway(reply)
        case "warm":
            cover.warm()
            reply(true)
        case "end":
            cover.end()
            reply(true)
        default:
            reply(false)
        }
    }

    private var libraryPresentation = LibraryPresentation()

    private func clearDividerPreview() {
        dividerPreview?.remove()
        dividerPreview = nil
    }

    private func splitPreview(_ body: JSONObject) {
        guard !isClosed else { return }
        if body["on"] as? Bool == true {
            clearDividerPreview()
            guard hosting, !pageResizing, let layout = paneLayout,
                  layout.split == body["split"] as? String, let items = body["items"] as? [String],
                  Set(items).count >= 2, Set(items).isSubset(of: layout.panes.map(\.item)) else { return }
            dividerPreview = SplitResizePreview(ground: ground, content: contentFrame, panes: layout.panes, items: Set(items))
            return
        }
        guard body["on"] as? Bool == false else { return }
        guard let preview = dividerPreview, preview.dragging, !pageResizing, hosting else {
            // Even a window with no measured starting panes needs the final layout.
            if body["json"] != nil { applyPageMessage("layout", body) }
            return
        }
        guard body["json"] != nil else { clearDividerPreview(); return }
        // Accept the measurement while the live-follow path is gated. Only
        // release queues placement. A cancelled gesture never starts a resize.
        sidebarResizing(true, divider: true)
        applyPageMessage("layout", body)
        preview.released()
        sidebarResizing(false, divider: true)
        if paneLayout?.panes == preview.initial { clearDividerPreview(); return }
        // A superseded or deduplicated placement can have no completion.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.25) { [weak self, weak preview] in
            guard let self, let preview, self.dividerPreview === preview else { return }
            self.clearDividerPreview()
        }
    }

    func pageSaid(_ op: String, _ body: JSONObject) {
        if op == "splitPreview" { splitPreview(body); return }
        if op == "tabSelection" {
            hasTabSelection = body["active"] as? Bool == true
            return
        }
        if op == "layout" {
            if body["afterPaint"] as? Bool == true, pageResizing, !isClosed {
                let id = libraryPresentation.queue(body)
                ThemeCover.afterPresentation(webView) { [weak self] in self?.presentLibrary(id, body) }
                return
            }
            // A reversal, a resize or a different page supersedes every outstanding frame.
            let end = libraryPresentation.ending
            libraryPresentation.cancel()
            applyPageMessage(op, body)
            if end { sidebarResizing(false) }
            return
        }
        applyPageMessage(op, body)
    }

    private func presentLibrary(_ id: Int, _ body: JSONObject) {
        guard !isClosed, libraryPresentation.accept(id) else { return }
        applyPageMessage("layout", body)
        if libraryPresentation.ending, libraryPresentation.pending == nil { sidebarResizing(false) }
    }

    private func applyPageMessage(_ op: String, _ body: JSONObject) {
        if var text = body["json"] as? String { return text.withUTF8 { said(op, $0) } }
        let data = op == "layout" ? (body["geometry"] as? JSONObject).flatMap { PageLayout.bytes($0) } : jsonText(SessionRules.json(body))
        guard let data else { return }
        data.withUnsafeBytes { said(op, $0.bindMemory(to: UInt8.self)) }
    }

    private func said(_ op: String, _ body: UnsafeBufferPointer<UInt8>) {
        // (Waiting to be shown in full screen: its page's word that it drew, or its readiness, may be what it waits for.)
        defer { if revealing { revealIfDrawn() } }
        switch core.said(op, body, content: contentFrame) {
        case .ready:
            guard !isReady else { return }
            isReady = true
            StartTrace.mark("its page drawn")
            Diagnostics.note("Margin's window \(id): its page drawn")
            show()
            visibilityChanged("its page drawn")
            owner?.onReady?(self)
            tellProfiles()
            if opensPalette {
                // (A new window of ⌘N: nothing shown, its palette open on "+ New Tab", as ⌘T opens it.)
                opensPalette = false
                if case .page(let json) = MarginMenuAction.newTab.effect { push(json) }
                Diagnostics.note("Margin's window \(id): a new window: its palette open")
            }
            if !chromeCovers.isEmpty { push(chromeJSON) }
            if core.strip > 0 { sayStrip() }
            if owner?.safariBare == true { sayBare() }
            if keysHeld != nil { push(keysHeldJSON) }
        case .layout(let taken, let panesChanged):
            guard taken else { return }
            if enteringFirst { prepareFirstFrame() }
            // (Not each frame of a drag of the sidebar's edge: its last layout, once it's let go.)
            if hosting, !pageResizing, let layout {
                let said = "\(layout.mode) \(Int(layout.left))/\(Int(layout.top))/\(Int(layout.right))/\(Int(layout.bottom)) in \(Int(layout.width))×\(Int(layout.height))"
                if said != hostingLayoutSaid {
                    hostingLayoutSaid = said
                    Diagnostics.note("Margin's window \(id): hosting, its page measured \(said) (window \(Int(window.frame.width))×\(Int(window.frame.height)), full screen \(window.styleMask.contains(.fullScreen)))")
                }
            }
            updatePage()
            // (A split's panes laid out again with the page area where it was: a divider dragged, the axis or the order
            // changed. The session places the panes' windows, docs/PEEK-SPLIT.md §4.)
            if hosting, panesChanged { owner?.onPanes?(self) }
            followStrip()
        case .peekRect(let next):
            // Where the theme draws the preview card page (overlay.ts reportPeekPage), in the window: the card's window goes there.
            guard next != cardRect else { return }
            cardRect = next
            owner?.onCardRect?(self)
        case .hits(let rects, let all):
            hits = rects
            captureAll = all
            if !buttonHits.isEmpty { core.setHits(hits + buttonHits, captureAll: all) }
            updatePage()
        case .chrome(let controls, let drags):
            let had = self.controls
            self.controls = controls
            panel.dragRegions = drags
            placeButtons()
            // (The window's own buttons are the base's while windowed: a press there isn't the panel's.)
            if had != controls { owner?.paneSceneChanged() }
        case .focus(_, let had):
            // (The core kept the field's word as it read the op: `pageWantsKeyboard` is it now.)
            if had != pageWantsKeyboard { owner?.paneSceneChanged() }
            // A field of Margin's wants the keys (the palette, ⌘T or the menu's New Tab; a rename, an editor): the panel
            // takes them, Margin isn't made active (before 2026-11-17 it was, and the hosted app went to its inactive
            // look; the Accessibility frontmost of 1d728d4a is now only a said last resort, `takeKeys`).
            let handingOff = toolHandoff != nil && toolHandoff == hosted
            toolHandoff = nil
            if pageWantsKeyboard { return takeKeys() }
            guard had else { return }
            // It let go (the palette closed, Escape): the panel lets go of them, the keys back to the hosted app shown.
            letGoKeys()
            if !handingOff { keysBack("a field of Margin's let go") }
        case .counts(let spaces, let items):
            guard rowCounts?.spaces != spaces || rowCounts?.items != items else { return }
            rowCounts = (spaces, items)
            owner?.onCounts?(self)
        case .want, .none:
            break
        case .fullScreen:
            toggleFullScreen()
        case .resizing(let on, let divider, let keep):
            // The sidebar's width being dragged, or let go (ui/behaviors/resize.ts), or a split's divider
            // (ui/behaviors/split.ts), or a theme switch's card moving with a size kept (overlay.ts movingSwap): the
            // session's (it holds the hosted window's placing, or every pane's follows).
            if !on, !divider, let last = libraryPresentation.pending {
                libraryPresentation.ending = true
                // Only the release needs a backstop if the page goes off screen before presentation.
                let id = last.id
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in
                    guard let self, self.libraryPresentation.ending, let step = self.libraryPresentation.pending, step.id == id else { return }
                    self.presentLibrary(step.id, step.body)
                }
                return
            }
            if on && libraryPresentation.ending { sidebarResizing(false) }
            sidebarResizing(on, divider: divider, keep: keep)
        case .haptic(let level):
            hapticTick(level: level)
        case .ask(let name, let arg):
            ask(name, arg)
        case .log(let warn, let text):
            let line = "Margin's window \(id): \(text)"
            if warn { Diagnostics.warn(line) } else { Diagnostics.note(line) }
        case .drawn:
            // (Kept by the core: a switch's freeze reads it, HostEngine `untilDrawn`.)
            break
        }
    }

    // Its page's word that a change of the sidebar's width began or is over, passed on once each way. A page that
    // goes (closed, its process ended, loaded again) mid-drag: over.
    // `divider`: a split's divider dragged (docs/PEEK-SPLIT.md §4), not the sidebar's edge: the same hold or live follow.
    private func sidebarResizing(_ on: Bool, divider: Bool = false, keep: CGSize? = nil) {
        libraryPresentation.cancel()
        guard on != pageResizing else { return }
        pageResizing = on
        owner?.onSidebarResizing?(self, on, divider, keep)
    }

    // ---- navigation: only overlay.html ----

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        let ours = url?.scheme == OverlaySchemeHandler.scheme && url?.host == "app" && url?.path == OverlaySchemeHandler.page.path && action.targetFrame?.isMainFrame == true
        decisionHandler(ours ? .allow : .cancel)
    }

    // Its page's process died: loaded again (its state comes with the new hello).
    // (Its first page's load, step by step, for Margin's start: StartTrace.)
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { StartTrace.mark("its page's load committed") }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { StartTrace.mark("its page's load finished") }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        Diagnostics.warn("Margin's window \(id): its page stopped: loading it again")
        let now = ProcessInfo.processInfo.systemUptime
        pages.pageStopped(at: now, sinceLoad: now - loadAsked) // (soon after its load, with the JIT off: OverlayJIT)
        cover.endNow()
        isReady = false
        hasTabSelection = false
        asked = false
        revealMark = nil
        clearDividerPreview()
        sidebarResizing(false)
        pages.ready { [weak self] in self?.loadPage() }
    }
    // Its page asked to load (Margin's scheme), and when (the uptime's seconds: OverlayPages `pageStopped`).
    private var loadAsked = 0.0
    private func loadPage() {
        loadAsked = ProcessInfo.processInfo.systemUptime
        webView.load(URLRequest(url: OverlaySchemeHandler.page))
    }
}

// Every Margin window, and what the menu bar asks of them.
final class MarginWindows {
    // A hosted window's own corners (the shell's private call: PrivateCalls.swift `cornerRadii`), given to each window
    // opened; nil: none read (square holes, as before).
    var hostedCorners: ((Int) -> [CGFloat]?)?
    // A hosted window's bounds (the shell's private call: PrivateCalls.swift `modelBounds`, the window server's own read
    // that waits for nothing of Margin's drawing), given to each window opened; nil: CGWindowList's (`serverBounds`).
    var windowedApp: ((Int) -> pid_t?)?
    var windowSizesItself: ((Int) -> Bool)? // its app is sizing it right now (HostEngine `sizesItself`)
    // A windowed app's page (WindowAppSurface.swift): the window server's call that puts a backing on its Desktop
    // (nil: no windowed app is shown), and a Margin window's Space shown again (its window number).
    var desktopPlacer: DesktopPlacer?
    var onSpaceShown: ((Int) -> Void)?
    var hostedBounds: ((Int) -> CGRect?)?
    struct Options {
        var singleSpace = false
        var harness = false
        var installsMenu = true
        var alwaysFullScreen = true // (Tirth, 2026-11-15) every Margin window full screen, never leaving it
        var hostsWindowed: Bool {
            !alwaysFullScreen && (harness || HostDestination.hostsAppsHere)
        }
        var front = FrontMechanism.level // how each window is kept in front of what it hosts
        // Hidden this long, a window's page is taken out of it (MarginWindowController `pageOut`); nil: never. A test's
        // windows never, unless one asks for it in its own options.
        var pageOutAfter: TimeInterval? = MarginWindows.pageOutAfter
    }

    // 30 s hidden: a quick look at another Space and back keeps it in. `defaults write com.unibox.margin
    // MarginPageOutWhenHidden -bool NO`: never.
    nonisolated static var pageOutAfter: TimeInterval? {
        UserDefaults.standard.object(forKey: "MarginPageOutWhenHidden") as? Bool ?? true ? (SessionRules.constants["pageOutAfter"] as? NSNumber)?.doubleValue ?? 30 : nil
    }

    let pages: OverlayPages
    let source: MarginWindowSource
    let options: Options
    // Picture in picture's floating panel (PipPanel.swift): the core's pushes for it from any window go there.
    private(set) lazy var pip: PipPanelController = {
        let p = PipPanelController(pages: pages, harness: options.harness)
        p.homeScreen = { [weak self] in (self?.front ?? self?.controllers.first)?.window.screen }
        return p
    }()
    // The theme package a window draws (JSON; its id and the theme of the space it shows given: the source's
    // `spaceTheme`, nil: none of its own), nil for Arcadia; the imported themes' index (JSON).
    var theme: (Int, String?) -> String? = { _, _ in nil }
    var themes: () -> String = { "[]" }
    var shareCSS: (String) -> String? = { _ in nil }
    // The profiles' names (JSON: `{ names: { browser: { id: name } }, fallback: { browser: id } }`; "null": none known),
    // for a space's tooltip (M2.10, Arc's: its profile's chip; ui/view-model.ts): told to each page as it's drawn and
    // again as they change (`tellProfiles`).
    var profiles: () -> String = { "null" }
    var apps: () -> String = { "null" } // the installed apps (ShellApps.swift), null with none read
    // A space's picture (M2.9 step 7, ShellBackgrounds.swift): `backgroundChoose` (the file picker) or `backgroundAdd`
    // (a dropped picture's bytes), answered `{ ok, result: { id } }`, `{ ok, result: null }` (cancelled) or `{ ok: false,
    // error }`. None: not here (a test's windows).
    var background: ((String, JSONObject) async -> JSONObject)?
    // A window's page area changed (MarginWindow.pageRect: hosting's own, or the hole's); its page drawn.
    var onPageRect: ((MarginWindowController, CGRect?) -> Void)?
    var onReady: ((MarginWindowController) -> Void)?
    var onLeavingFullScreen: ((MarginWindowController) -> Void)? // about to leave full screen while hosting
    var onLeftFullScreen: ((MarginWindowController) -> Void)? // left full screen while hosting
    var onFirstEntry: ((MarginWindowController) -> Void)?
    var onEnteredFullScreen: ((MarginWindowController) -> Void)? // in full screen (again)
    var onPagePress: ((MarginWindowController, CGPoint) -> Void)? // a press in its page area around a window-mode host's window
    var onCaughtPress: ((MarginWindowController, CGPoint) -> Void)? // a card open: a press on the page area around its content (docs/PEEK-SPLIT.md §2)
    var onCardRect: ((MarginWindowController) -> Void)? // its page's <m-preview-page> moved, came or went (`cardRect`)
    var onPanes: ((MarginWindowController) -> Void)? // a split's panes laid out again by its page (docs/PEEK-SPLIT.md §4)
    // A window closing while it hosts: what it shows parked, then the closure called (it closes then).
    var onClosing: ((MarginWindowController, @escaping () -> Void) -> Void)?
    var onClosed: ((Int, Bool) -> Void)? // a window closed (its id; true: as Margin quits, closeAll): gone from `controllers`
    // The keys back to the hosted app shown (a field of Margin's let go of them, a press in Margin's UI ended, a menu
    // item of Margin's ran): that app activated again, which it already is (it never stopped being the active app).
    var onFieldClosed: ((MarginWindowController) -> Void)?
    var onOpen: ((MarginWindowController) -> Void)? // a window made, before its page loads (the session: the item it showed last)
    var onSidebarResizing: ((MarginWindowController, Bool, Bool, CGSize?) -> Void)? // a change of its sidebar's width (or a split's divider: true) began (a drag), or is over; the size its follow keeps, if any
    var onCounts: ((MarginWindowController) -> Void)? // its sidebar's spaces or numbered rows changed in number (its rowCounts)
    var onDisplay: ((MarginWindowController, CGRect) -> Void)? // its window on another display now (its frame, top left)
    var browser = "safari" // the engine hosted pages are in (Settings offers its features)
    // The quick windows' bars (QuickBar.swift): the core's pushes for them from any window go there.
    private(set) lazy var quickBars = QuickBars(pages: pages, harness: options.harness)
    /// The profiles' names told again to every window's page (they changed: MarginWindows.profiles).
    func tellProfiles() { for c in controllers { c.tellProfiles() } }
    /// The imported themes' index told again to every window's page (one stored, linked, unlinked or removed: Settings
    /// lists them).
    func tellThemes() {
        let list = themes()
        for c in controllers where c.isReady { c.push(#"{"type":"themes","list":"# + list + "}") }
    }
    /// A message for every ready window's page (the theme store's rows).
    func tell(_ json: String) { for c in controllers where c.isReady { c.push(json) } }
    /// A stored theme changed under the same id: each window drawing it draws it again.
    func themeStored() { for c in controllers { c.themeStored() } }
    private(set) var controllers: [MarginWindowController] = []
    private var lastKey: MarginWindowController?
    private var nextId = 1
    private let pointer = PointerWatch()
    // Keep real desktop/activation events out of simulated Space changes.
    let workspaceEvents: NotificationCenter
    let menuTarget = MarginMenuTarget()
    private(set) lazy var menu: NSMenu = MarginMenu.build(target: menuTarget, fullScreenItem: !options.alwaysFullScreen)

    init(pages: OverlayPages, source: MarginWindowSource, options: Options = Options()) {
        self.pages = pages
        self.source = source
        self.options = options
        workspaceEvents = options.harness ? NotificationCenter() : NSWorkspace.shared.notificationCenter
        source.onChange = { [weak self] in self?.sourceChanged() }
        menuTarget.handle = { [weak self] action in self?.perform(action) }
        menuTarget.enabled = { [weak self] action in action == .newWindow || self?.front != nil }
        pointer.onMove = { [weak self] at, held in
            for c in self?.controllers ?? [] { c.pointerMoved(at, buttonsDown: held) }
        }
        if !options.harness { startKeyRelay(); startWheelPhases(); startPointers() }
        pointer.onPress = { [weak self] at, number in for c in self?.controllers ?? [] { c.pressed(at, number: number) } }
        // Margin activated (its Dock icon, ⌘-Tab): each window in front of what it hosts (the `order` mechanism orders
        // it there again), and one still not in full screen, its toggle ignored while Margin wasn't active, asked again.
        activeObserver = NotificationCenter.default.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { for c in self?.controllers ?? [] { c.keepFront(); c.appBecameActive(); c.becameActive(); c.activeOverDesktop() } }
        }
        activatingObserver = NotificationCenter.default.addObserver(forName: NSApplication.willBecomeActiveNotification, object: nil, queue: nil) { [weak self] _ in
            MainActor.assumeIsolated { for c in self?.controllers ?? [] { c.desktopBackings?.hideForActivation() } }
        }
        // The displays changed (a monitor connected or gone, the lid closed, another resolution): each window laid out for
        // its display again (`displayChanged`).
        screenObserver = NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { for c in self?.controllers ?? [] { c.displayChanged("the displays changed") } }
        }
        // The system's light or dark changed: each page told (`saySystemAppearance`; Margin never sets its own app's).
        appearanceWatch = NSApplication.shared.observe(\.effectiveAppearance, options: []) { [weak self] _, _ in
            DispatchQueue.main.async { MainActor.assumeIsolated { for c in self?.controllers ?? [] { c.saySystemAppearance() } } }
        }
        // (Margin's menus open, any of them: the menu bar watch keeps the keys while one is.)
        menuObservers = [
            NotificationCenter.default.addObserver(forName: NSMenu.didBeginTrackingNotification, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.menusTracking += 1 } },
            NotificationCenter.default.addObserver(forName: NSMenu.didEndTrackingNotification, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { if let s = self { s.menusTracking = max(0, s.menusTracking - 1) } } },
        ]
        // Another Space current, or another app in front (a hosted app activated: its window may have come over
        // Margin's at the same level): in front of it again (a window not on the current Space: nothing, `keepFront`).
        let workspace = workspaceEvents
        frontObservers = [
            workspace.addObserver(forName: NSWorkspace.activeSpaceDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated {
                    for c in self?.controllers ?? [] { c.spaceChanged(); c.keepFront() }
                    self?.paneSceneChanged()
                }
            },
            workspace.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { [weak self] note in
                let pid = (note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication)?.processIdentifier
                MainActor.assumeIsolated {
                    for c in self?.controllers ?? [] {
                        c.followDesktop(pid)
                        c.keepFront()
                        c.tryFullScreen("an app activated")
                    }
                    self?.onFrontApp?(pid) // (all panes active: the split's other panes kept active again)
                }
            },
        ]
    }

    private var activeObserver: NSObjectProtocol?
    private var activatingObserver: NSObjectProtocol?
    private var screenObserver: NSObjectProtocol?
    private var appearanceWatch: NSKeyValueObservation?
    private var menuObservers: [NSObjectProtocol] = []
    private(set) var menusTracking = 0
    private var frontObservers: [NSObjectProtocol] = []
    deinit {
        for o in menuObservers { NotificationCenter.default.removeObserver(o) }
        if let keyRelay { NSEvent.removeMonitor(keyRelay) }
        if let wheelPhases { NSEvent.removeMonitor(wheelPhases) }
        if let pointers { NSEvent.removeMonitor(pointers) }
        if let activeObserver { NotificationCenter.default.removeObserver(activeObserver) }
        if let activatingObserver { NotificationCenter.default.removeObserver(activatingObserver) }
        if let screenObserver { NotificationCenter.default.removeObserver(screenObserver) }
        if let quitObserver { NotificationCenter.default.removeObserver(quitObserver) }
        paneTap?.stop()
        for o in frontObservers { workspaceEvents.removeObserver(o) }
    }

    var anyVisible: Bool { controllers.contains { $0.window.isVisible } }

    // ---- a key that reached Margin while the keyboard is the hosted app's ----

    // The old shell's key relay (7d7f62aa, 2026-11-08), for Margin's panel: a press in a non-activating panel moves the
    // keyboard to Margin without making it the front app, and the keys go back as the press ends (`afterPress`). A
    // key that comes before that, or in any case Margin should never have, goes on to the app shown (its press and its
    // release, as it would have had them there) and the keys are handed back with it; said the first time and every
    // 100th (which key never). Margin's only when one of its windows really takes keys then: a field of Margin's in the
    // panel, the quit prompt, a picker, or Margin the front app.
    enum KeyWindow: Equatable { case none, base, panel, other }
    static func relayTarget(keyWindow: KeyWindow, fieldWantsKeys: Bool, front: pid_t?, margin: pid_t, shown: pid_t?) -> pid_t? {
        guard let front, front != margin, let shown, shown == front else { return nil }
        return keyWindow == .other || fieldWantsKeys ? nil : shown
    }
    private var keyRelay: Any?
    // The trackpad's phases over a window's UI (its panel): told to its page as they change (`wheelPhase`), for the
    // space swipe, which a web page's wheel events don't tell. Never consumed: the event goes on to the web view as is.
    private var wheelPhases: Any?
    private var wheelMoves = WheelMoves()
    private func startWheelPhases() {
        guard wheelPhases == nil else { return }
        wheelPhases = NSEvent.addLocalMonitorForEvents(matching: .scrollWheel) { [weak self] event in
            guard let self, event.hasPreciseScrollingDeltas, let c = self.controllers.first(where: { $0.panel === event.window }) else { return event }
            if event.phase.contains(.mayBegin) || event.phase.contains(.began) { self.wheelMoves = WheelMoves() }
            if event.momentumPhase.isEmpty, event.phase.contains(.began) || event.phase.contains(.changed) {
                self.wheelMoves.add(at: event.timestamp, dx: -Double(event.scrollingDeltaX), dy: -Double(event.scrollingDeltaY))
            }
            guard let name = MarginWindowController.wheelPhaseName(phase: event.phase, momentum: event.momentumPhase) else { return event }
            c.wheelPhase(name, at: event.timestamp, moves: name == "ended" || name == "cancelled" ? self.wheelMoves : nil)
            return event
        }
    }
    // The device each gesture over a window's UI comes from (PointerKind.swift), told to its page (`tellPointer`). Never
    // consumed: the event goes on as is.
    private var pointers: Any?
    let gestureDevice = PointerClassifier()
    private func startPointers() {
        guard pointers == nil else { return }
        pointers = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .otherMouseDown, .pressure, .scrollWheel]) { [weak self] event in
            guard let self, let c = self.controllers.first(where: { $0.panel === event.window }) else { return event }
            self.pointerSaw(event: event, in: c)
            return event
        }
    }
    /// An event's facts over a window's UI: what's new told to its page.
    func pointerSaw(_ facts: PointerFacts, in c: MarginWindowController) {
        guard let kind = gestureDevice.see(facts) else { return }
        c.tellPointer(kind, haptics: PointerClassifier.hapticsPlay(), uiSounds: PointerClassifier.interfaceSounds())
    }
    private func pointerSaw(event: NSEvent, in c: MarginWindowController) {
        if let facts = PointerFacts(event) { pointerSaw(facts, in: c) }
    }
    private(set) var keysRelayed = 0
    private func startKeyRelay() {
        guard keyRelay == nil else { return }
        keyRelay = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .keyUp]) { [weak self] event in
            guard let self else { return event }
            let shownWindow = self.controllers.first { $0.hosted != nil && $0.pageState == .shown && $0.onCurrentSpace() }
            let key = NSApp.keyWindow
            let kind: KeyWindow = key == nil ? .none : self.controllers.contains { $0.panel === key } ? .panel : self.controllers.contains { $0.window === key } ? .base : .other
            let wants = self.controllers.contains { $0.pageWantsKeyboard }
            guard let c = shownWindow, let pid = Self.relayTarget(keyWindow: kind, fieldWantsKeys: wants, front: NSWorkspace.shared.frontmostApplication?.processIdentifier,
                                                                  margin: ProcessInfo.processInfo.processIdentifier, shown: c.hosted.flatMap { c.hostedPid($0) }),
                  let cg = event.cgEvent?.copy() else { return event }
            cg.postToPid(pid)
            if event.type == .keyDown {
                self.keysRelayed += 1
                if self.keysRelayed == 1 || self.keysRelayed % 100 == 0 {
                    Diagnostics.warn("a key reached Margin while the keyboard is the app shown's (Margin's key window: \(kind)): sent on to it, the keys handed back (\(self.keysRelayed) so far)")
                }
                c.keysBack("a key reached Margin")
            }
            return nil
        }
    }

    // The key one, else the one key last, else the newest.
    var front: MarginWindowController? {
        controllers.first { $0.window.isKeyWindow || $0.panel.isKeyWindow }
            ?? lastKey.flatMap { k in controllers.first { $0 === k } } ?? controllers.last
    }

    // Margin's menu bar (not in a test: its app's menu stays the test's).
    func installMenu() {
        guard options.installsMenu, !options.harness else { return }
        // (AppKit adds its own Enter Full Screen item to a View menu unless told not to: Margin never leaves full screen.)
        if options.alwaysFullScreen { UserDefaults.standard.register(defaults: ["NSFullScreenMenuItemEverywhere": false]) }
        NSApp.mainMenu = menu
        NSApp.windowsMenu = menu.items.first { $0.submenu?.identifier?.rawValue == "margin.window-menu" }?.submenu
    }

    // A window that holds its close while its Space's apps are given back (the session's: HostEngine
    // `releaseGroup`): the extra time that may take; nil: none to give back.
    var closeHold: ((MarginWindowController) -> TimeInterval?)?

    // A new window the person asked for (⌘N, New Window, the core's `newWindow`): the space of the window it came
    // from (`from`, else the one in front: the core's window_space.rs), nothing shown, its palette open.
    // Not while an app is being opened or placed (the host engine's operation under way), nor while the first window
    // shows its last item again: the new window's Space made current then, the app couldn't join its own window's
    // Space and was left on the Desktop (the real Mac 2026-12-18 17:13:00, ⌘N a second after Margin opened). Held
    // instead, with a toast in the window it was asked in. The shell's: what's under way.
    var newWindowHeld: () -> (busy: Bool, resuming: Bool) = { (false, false) }
    nonisolated static func newWindowToast(busy: Bool, resuming: Bool) -> String? {
        busy || resuming ? "Still opening an app. Try New Window again in a moment." : nil
    }

    @discardableResult
    func openNew(from source: MarginWindowController? = nil) -> MarginWindowController? {
        let from = source ?? front ?? lastKey
        let held = newWindowHeld()
        if let toast = Self.newWindowToast(busy: held.busy, resuming: held.resuming) {
            Diagnostics.note("New Window held: \(held.busy ? "an app being opened or placed" : "the first window showing its last item again")\(from.map { ", its toast in Margin's window \($0.id)" } ?? "")")
            if let from, let json = try? JSONSerialization.data(withJSONObject: ["type": "toast", "text": toast]),
               let text = String(data: json, encoding: .utf8) { from.push(text) }
            return nil
        }
        return open(from: from?.id, palette: true)
    }

    @discardableResult
    func open(_ windowOptions: MarginWindowController.Options? = nil, from: Int? = nil, palette: Bool = false) -> MarginWindowController {
        var o = windowOptions ?? MarginWindowController.Options()
        o.harness = o.harness || options.harness
        o.singleSpace = options.singleSpace && !o.harness
        o.alwaysFullScreen = o.alwaysFullScreen || options.alwaysFullScreen
        o.hostsWindowed = options.hostsWindowed && !o.alwaysFullScreen
        if windowOptions == nil { o.front = options.front }
        if windowOptions == nil, !o.harness { o.pageOutAfter = options.pageOutAfter }
        let controller = MarginWindowController(id: nextId, pages: pages, options: o)
        nextId += 1
        controller.owner = self
        controller.openedFrom = from
        controller.opensPalette = palette
        if let corners = hostedCorners { controller.hostedCorners = corners }
        if let bounds = hostedBounds { controller.hostedBounds = bounds }
        controller.window.onPageRectChange = { [weak self, weak controller] rect in
            guard let self, let controller else { return }
            self.onPageRect?(controller, rect)
        }
        controllers.append(controller)
        if !options.harness { pointer.start() }
        Diagnostics.note("Margin's window \(controller.id) opened (\(controllers.count) open)\(from.map { ", from window \($0)" } ?? "")")
        onOpen?(controller)
        controller.load()
        return controller
    }

    // Margin opened again (its Dock icon, opened by hand): the window in front shown, or a new one.
    func reopen() {
        if let front { front.show() } else { open() }
    }

    // (Run while Margin is the active app, its menu bar's: the app shown gets the activation back after, `menuItemRan`.)
    // Margin's own menu items held (the start screen up, HostedSession `startupShown`): none of them runs.
    var holdsMenu: () -> Bool = { false }
    // Margin made the window server's front process, `window` its window, as a click would (the shell's: the host
    // engine's private call); false: not taken (AppKit's activation tried then).
    var takeFront: (Int) -> Bool = { _ in false }
    // A window's Space made the current one of its display (the host engine's); false: not (or no engine).
    var showSpace: (Int) -> Bool = { _ in false }
    func perform(_ action: MarginMenuAction) {
        if holdsMenu() { return Diagnostics.note("Margin's menu: \(action.rawValue) not now, the start screen is up") }
        if action == .newWindow { openNew(); return }
        // (The one on the Space shown: never a window the person isn't looking at, the last key one in another Space.)
        if action == .closeWindow, let shown = controllers.first(where: { $0.window.isOnActiveSpace && $0.window.isVisible }) {
            shown.run(action)
            return
        }
        front?.run(action)
        front?.menuItemRan()
    }

    func becameKey(_ controller: MarginWindowController) {
        lastKey = controller
        onKey?(controller.id)
    }
    // A Margin window brought in front (its item from another window comes back: HostedSession `focused`).
    var onKey: ((Int) -> Void)?
    // A press on a window's card (its item in another Margin window): the item back there, as when it's brought in front.
    func cardPressed(_ controller: MarginWindowController) {
        Diagnostics.note("Margin's window \(controller.id): its card pressed: its item back here")
        onKey?(controller.id)
    }

    func closed(_ controller: MarginWindowController) {
        let looked = !closingAll && !options.harness && (controller.closedWhereLooked || controller.window.isOnActiveSpace)
        controllers.removeAll { $0 === controller }
        if lastKey === controller { lastKey = nil }
        controller.teardown() // (closing already)
        if controllers.isEmpty { pointer.stop() }
        Diagnostics.note("Margin's window \(controller.id) closed (\(controllers.count) open; Margin keeps running)")
        onClosed?(controller.id, closingAll)
        paneSceneChanged()
        // (Closed where the person was looking: another Margin window shown, its Space made current once macOS has taken
        // the closed one's down, never the Desktop macOS falls back to; the real Mac 2026-12-18 18:05:17.)
        guard looked, let next = lastKey ?? controllers.last else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self, weak next] in
            guard let self, let next, !next.isClosed, !self.controllers.contains(where: { $0.window.isOnActiveSpace }) else { return }
            let space = self.showSpace(next.window.windowNumber)
            let front = self.takeFront(next.window.windowNumber)
            if !front { NSApp.activate(ignoringOtherApps: true) }
            next.window.makeKeyAndOrderFront(nil)
            Diagnostics.note("Margin's window \(next.id) shown after window \(controller.id) closed (its Space \(space ? "made current" : "not made current"))")
        }
    }

    // The screen held still by a freeze, or shown again (the host system's, from its freezer): each window's theme cover
    // holds its reveal meanwhile (ThemeCover `hold`).
    func screenHeld(_ on: Bool) { for c in controllers { c.cover.hold(on) } }

    func closeAll() {
        endPaneTap("Margin quits")
        closingAll = true
        for c in controllers { c.close() }
        controllers = []
        lastKey = nil
        pointer.stop()
        closingAll = false
        onPanesActive?(nil) // (all panes active: no split shown any more)
    }

    // ---- the first click in another pane (PaneClickTap.swift) ----

    // The tap exists only while a Margin window shows several hosted windows on the current Space, Accessibility is
    // granted and Margin isn't quitting; it's told each change of that window's panes (`paneScene`). No longer wanted:
    // every press passes at once, and the tap goes `paneTapGrace` later unless it's wanted again by then (a layout's
    // change takes the panes away for a moment), at once when Margin quits.
    // `makePaneTap`: the real tap (never in a test, MARGIN_APP_TESTS); a test's stand-in otherwise. Its word on each press
    // it held comes back on the main thread (`onPaneClick`), its own lines into the log.
    lazy var makePaneTap: (_ report: @escaping @Sendable (PaneClickResult) -> Void, _ said: @escaping @Sendable (String) -> Void) -> PaneClickTapping? = { [weak self] report, said in
        guard !PrivateCalls.inTests else { return nil }
        let core = PaneClickCore(focuser: AXPaneFocus(fronting: self?.paneFronting(), delivery: self?.paneDelivery()), report: report)
        core.said = said
        core.moved = { pid, window in DispatchQueue.main.async { MainActor.assumeIsolated { self?.onWindowMoved?(pid, window) } } }
        return PaneClickTap(core: core, said: said)
    }
    // A press on Margin's own panel through the same tap (docs/SIDEBAR-PRESS.md): wanted while a Margin window on the
    // current Space hosts and the part isn't off (`defaults write com.unibox.margin MarginSidebarTap -bool NO`: today's
    // hand-back after a routed press). Its delivery is public calls only (PaneClickTap.swift `PanelEvents`): no records
    // needed. A test's stand-in answers its own.
    var sidebarTap: () -> Bool = { UserDefaults.standard.object(forKey: "MarginSidebarTap") as? Bool != false }
    // All panes active (PanesActive.swift): the window server's front process for the tap (the engine's; nil: none), the
    // split as the engine is told it (each change of the scene), each change of the front app (NSWorkspace's, the tap's
    // focus), and the apps kept active as the engine says them (the tap's scene carries them).
    var onWindowMoved: ((pid_t, Int) -> Void)? // a windowed app's window moved by a drag the tap ended: put back
    var paneFronting: () -> PaneFronting? = { nil }
    var paneDelivery: () -> PaneFronting? = { nil }
    var onPanesActive: ((PaneClickScene?) -> Void)?
    var onFrontApp: ((pid_t?) -> Void)?
    private(set) var keptActive: Set<pid_t> = []
    private var paneSceneTold: PaneClickScene?
    // Margin's screen held over a hosted window's full-screen ask (ScreenCover.swift, HostEngine `screenCover`): over the
    // window of Margin's on the active Space. Whether it's up.
    private let screenCoverPanel = ScreenCover()
    // The cover's own Space over the transitions (CoverSpace.swift), nil: a panel as before.
    var coverSpace: CoverSpace? {
        get { screenCoverPanel.space }
        set { screenCoverPanel.space = newValue }
    }
    // A picture of the hosted page that shows through a Margin window's page area (its web view's, from its browser's
    // copy: `hostPicture`), at that window's frame (the window server's coordinates), taken just before a screen cover is
    // asked over it (HostEngine `prepareScreenCover`): the cover's under Margin's picture. Used once, `coverPageFresh` at most.
    // (A split's panes: one picture each, back to front as the window server has them, each at its own window's frame.)
    struct CoverPage {
        struct Part {
            let window: Int // the hosted window's number
            let image: CGImage
            let frame: CGRect
        }
        let shell: Int
        let parts: [Part]
        let at: Date
        init(shell: Int, parts: [Part], at: Date) {
            self.shell = shell
            self.parts = parts
            self.at = at
        }
        init(shell: Int, window: Int, image: CGImage, frame: CGRect, at: Date) {
            self.init(shell: shell, parts: [Part(window: window, image: image, frame: frame)], at: at)
        }
        // The parts back to front as the window server has them (`front`: on-screen windows, front to back); one it
        // doesn't list keeps its place among those it doesn't list, behind the rest; nothing read: as they were.
        static func backToFront(_ parts: [Part], front: [Int]) -> [Part] {
            guard !front.isEmpty else { return parts }
            let rank = Dictionary(front.enumerated().map { ($1, $0) }, uniquingKeysWith: { a, _ in a })
            return parts.enumerated().sorted { a, b in
                let x = rank[a.element.window] ?? Int.max, y = rank[b.element.window] ?? Int.max
                return x != y ? x > y : a.offset < b.offset
            }.map(\.element)
        }
        // Whether it fills every part of the page area that shows a hosted window through it: each hole inside one of
        // its windows' frames.
        func covers(_ hole: CGRect?, _ holes: [CGRect]) -> Bool {
            let all = (hole.map { [$0] } ?? []) + holes
            return !all.isEmpty && all.allSatisfy { h in parts.contains { $0.frame.insetBy(dx: -1, dy: -1).contains(h) } }
        }
    }
    var coverPage: CoverPage?
    static let coverPageFresh: TimeInterval = 3
    // The Margin window `shell` on the active Space, shown, whose page area shows a hosted window through it: its id
    // (the session's key) and those holes. Nil: none (nothing to take a picture of for a cover).
    // With them, the hosted windows it shows (a split's panes, back to front; the one hosted alone), each at its bounds.
    // Why `seenThrough` found none, said with a refused cover's picture.
    func seenThroughWhyNot(shell: Int?) -> String {
        if options.harness { return "the harness" }
        guard let c = controllers.first(where: { $0.number == shell }) else { return "no Margin window \(shell.map(String.init) ?? "nil")" }
        if !c.onCurrentSpace() || !c.window.isVisible { return "Margin's window not on the current Space" }
        if c.hole == nil && c.holes.isEmpty { return "nothing shows through" }
        let numbers = c.visibleHosts.isEmpty ? (c.hosted.map { [$0] } ?? []) : c.visibleHosts.map(\.window)
        if numbers.isEmpty { return "no hosted window known" }
        let unread = numbers.filter { MarginWindowController.serverBounds($0) == nil }
        return unread.isEmpty ? "unknown" : "window \(unread.map(String.init).joined(separator: ", ")) not read"
    }
    // (`engine`: the host engine's windows shown, back to front, taken when it knows more of them than this window was
    // told: a split being restored.)
    func seenThrough(shell: Int?, engine: [Int] = []) -> (id: Int, holes: [CGRect], windows: [(number: Int, frame: CGRect)])? {
        guard !options.harness, let c = controllers.first(where: {
            $0.number == shell && $0.onCurrentSpace() && $0.window.isVisible
        }) else { return nil }
        let holes = (c.hole.map { [$0] } ?? []) + c.holes
        guard !holes.isEmpty else { return nil }
        let told = c.visibleHosts.isEmpty ? (c.hosted.map { [$0] } ?? []) : c.visibleHosts.map(\.window)
        let numbers = engine.count > told.count ? engine : told
        var windows: [(number: Int, frame: CGRect)] = []
        for n in numbers {
            guard let frame = MarginWindowController.serverBounds(n) else { return nil }
            windows.append((n, frame))
        }
        guard !windows.isEmpty else { return nil }
        return (c.id, holes, windows)
    }
    // The covered route's band for Margin's window `shell` (HostEngine `onBand`), nil: none.
    func setBand(_ band: CGFloat?, shell: Int) -> CGFloat {
        controllers.first { $0.number == shell }?.setBand(band) ?? 0
    }
    // Safari's windows have no toolbar (HostEngine `onBare`, SafariBare.swift): each window's page told (`hostBare`), so
    // its split draws no band above a stacked Safari pane; a window opened later told as its page draws.
    private(set) var safariBare = false
    func setSafariBare(_ on: Bool) {
        guard on != safariBare else { return }
        safariBare = on
        for c in controllers { c.sayBare() }
    }
    // Whether the screen's cover is up in that Space, over macOS's own transitions: what a freeze would hold, it holds.
    var screenCoverAbove: Bool { screenCoverPanel.isUp && screenCoverPanel.above }
    // Whether the cover is on the screen as it's meant to be seen (true: none up): two frames at least since it went up,
    // and the page lent to it drawn there (`lentDrawn`), `coverDrawnMax` at most. Until then a freeze under it is kept.
    static let coverDrawnMax: TimeInterval = 0.25
    var screenCoverDrawn: Bool {
        guard screenCoverPanel.isUp, let up = screenCoverPanel.upAt else { return true }
        let since = CACurrentMediaTime() - up
        guard since >= ScreenCover.drawnMin else { return false }
        // (Its page still to be lent (`lendWhenUp`): not yet, `coverDrawnMax` at most.)
        if lendTimer != nil { return since >= MarginWindows.coverDrawnMax }
        guard let drawn = controllers.first(where: { $0.pageLent })?.lentDrawn else { return true }
        return drawn() || since >= MarginWindows.coverDrawnMax
    }
    func screenCover(_ on: Bool, shell: Int?) -> Bool {
        guard on else {
            screenCoverPanel.hide()
            return false
        }
        guard !options.harness, let c = controllers.first(where: {
            $0.number == shell && $0.onCurrentSpace() && $0.window.isVisible
        }) else { return false }
        // (A hosted window showing through its page area: a picture of Margin's windows is never opaque there, so none is
        // taken. Under the freeze while a swipe's theme cover moved, 1.04 s passed between the window's ask and that
        // picture's refusal (2026-12-10 20:45:26, 20:53:54, the real screen); a refused one now says its picture's time.)
        // With a picture of that hosted page just taken (`coverPage`, by its browser's copy), drawn under Margin's: covered.
        var under: [(CGImage, CGRect)] = []
        var hosted: Int?
        if c.hole != nil || !c.holes.isEmpty {
            let page = coverPage
            coverPage = nil
            guard let page, page.shell == c.number, Date().timeIntervalSince(page.at) < MarginWindows.coverPageFresh, page.covers(c.hole, c.holes) else {
                Diagnostics.note("Margin's window \(c.id): screen cover: a hosted window shows through its page area: none (no picture taken)")
                return false
            }
            under = page.parts.map { ($0.image, $0.frame) }
            hosted = page.parts.first?.window
        }
        guard screenCoverPanel.show(over: c.window, under: under, hosted: hosted, say: { Diagnostics.note("Margin's window \(c.id): \($0)") }) else { return false }
        if !under.isEmpty { Diagnostics.note("Margin's window \(c.id): screen cover: its hosted page's picture under it") }
        lendWhenUp(c)
        return true
    }
    // Its page lent to the cover, live, over the picture, once the cover is on the screen (`ScreenCover.drawnMin` since
    // it went up); given back as the cover goes, whatever lets it go. Lent at once, Margin's window was seen with no page
    // in it, the whole screen white for two frames, before the cover's first frame (Calendar's first open, the real Mac
    // 2026-12-20 02:48:34). Nothing if the cover went (or went up again) meanwhile.
    private var lendTimer: Timer?
    private func lendWhenUp(_ c: MarginWindowController) {
        lendTimer?.invalidate()
        lendTimer = nil
        let show = screenCoverPanel.shows
        if tryLend(c, show: show) { return }
        lendTimer = Timer.scheduledTimer(withTimeInterval: 1.0 / 120, repeats: true) { [weak self, weak c] t in
            MainActor.assumeIsolated {
                guard let self, let c, !self.tryLend(c, show: show) else {
                    t.invalidate()
                    if self?.lendTimer === t { self?.lendTimer = nil }
                    return
                }
            }
        }
    }
    // Lent, or nothing more to do (the cover gone or up again since): true; still too soon: false.
    private func tryLend(_ c: MarginWindowController, show: Int) -> Bool {
        guard screenCoverPanel.isUp, screenCoverPanel.shows == show, let up = screenCoverPanel.upAt else { return true }
        guard CACurrentMediaTime() - up >= ScreenCover.drawnMin else { return false }
        if !controllers.contains(where: { $0.pageLent }), let view = screenCoverPanel.view, let frame = screenCoverPanel.frame,
           c.lendPage(to: view, frame: frame) {
            screenCoverPanel.willHide = { [weak c] in c?.pageBack("the screen's cover let go") }
        }
        return true
    }

    func keptActiveChanged(_ pids: Set<pid_t>) {
        guard pids != keptActive else { return }
        keptActive = pids
        guard let tap = paneTap, var s = paneSceneTold else { return }
        s.kept = pids
        paneSceneTold = s
        tap.update(s)
    }
    var paneTapTrusted: () -> Bool = { AXIsProcessTrusted() }
    var paneTapGrace: TimeInterval = 1
    var onPaneClick: ((MarginWindowController, PaneClickResult) -> Void)?
    var onWindowPressed: ((Int) -> Void)? // ...whichever window it was, one shown alone too
    private(set) var paneTap: PaneClickTapping?
    private(set) var paneTapsMade = 0 // (the tests read them)
    private(set) var paneTapsEnded = 0
    private var paneTapEnd: DispatchWorkItem?
    private var paneTapRefusedSaid = false
    private var closingAll = false
    private var quitObserver: NSObjectProtocol?

    // A Margin window's panes changed (its holes, a field of Margin's took or let go of the keys, the Space changed, a
    // window closed): the tap made, told, or let go. The split's panes as before (all panes active hears only them);
    // every hosting window's panel with them, or alone (docs/SIDEBAR-PRESS.md).
    func paneSceneChanged() {
        let split = closingAll ? nil : controllers.lazy.compactMap { $0.paneScene }.first
        onPanesActive?(split)
        let panels = closingAll || !sidebarTap() ? [] : controllers.compactMap { $0.panelScene }
        var scene = split ?? (closingAll ? nil : controllers.lazy.compactMap { $0.desktopScene }.first)
        if !panels.isEmpty {
            if scene == nil { scene = PaneClickScene(marginWindows: controllers.flatMap { [$0.window.windowNumber, $0.panel.windowNumber] }.filter { $0 > 0 }) }
            scene?.panels = panels
        }
        scene?.kept = keptActive
        paneSceneTold = scene
        guard let scene else {
            guard let tap = paneTap else { return }
            tap.update(nil)
            guard paneTapEnd == nil else { return }
            if paneTapGrace <= 0 { return endPaneTap("nothing hosted or split on the current Space") }
            let end = DispatchWorkItem { [weak self] in self?.endPaneTap("nothing hosted or split on the current Space") }
            paneTapEnd = end
            DispatchQueue.main.asyncAfter(deadline: .now() + paneTapGrace, execute: end)
            return
        }
        paneTapEnd?.cancel()
        paneTapEnd = nil
        if let tap = paneTap { return tap.update(scene) }
        guard paneTapTrusted() else {
            if !paneTapRefusedSaid { Diagnostics.note("press tap: Accessibility isn't granted: a first click in another pane only focuses it, and a press on Margin's sidebar hands the keys back after it, as before") }
            paneTapRefusedSaid = true
            return
        }
        let report: @Sendable (PaneClickResult) -> Void = { [weak self] r in
            DispatchQueue.main.async { MainActor.assumeIsolated { self?.paneClicked(r) } }
        }
        let said: @Sendable (String) -> Void = { line in DispatchQueue.main.async { MainActor.assumeIsolated { Diagnostics.note(line) } } }
        guard let tap = makePaneTap(report, said) else { return }
        paneTap = tap
        paneTapsMade += 1
        tap.update(scene)
        tap.start()
        if quitObserver == nil {
            quitObserver = NotificationCenter.default.addObserver(forName: NSApplication.willTerminateNotification, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.endPaneTap("Margin quits") }
            }
        }
    }

    private func endPaneTap(_ why: String) {
        paneTapEnd?.cancel()
        paneTapEnd = nil
        guard let tap = paneTap else { return }
        tap.update(nil)
        tap.stop()
        paneTap = nil
        paneTapsEnded += 1
        Diagnostics.note("press tap: off (\(why))")
    }

    // A press the tap gave its pane's window the keys for (the monitor's press of `number` at `at`), consumed.
    func paneTapClaimed(number: Int, at: CGPoint) -> Bool { paneTap?.claimed(number: number, at: at) ?? false }
    // A press the tap delivered to a Margin window's panel (its release's `number`), consumed: the keyboard never moved.
    func panelTapClaimed(number: Int) -> Bool { paneTap?.claimedPanel(number: number) ?? false }

    private func paneClicked(_ r: PaneClickResult) {
        if case .delivered = r.outcome, r.crossApp { onFrontApp?(r.pid) } // (its app the front one: the one before kept active)
        onWindowPressed?(r.window)
        guard let c = controllers.first(where: { $0.visibleHosts.contains { $0.window == r.window } }) else { return }
        onPaneClick?(c, r)
    }

    private func sourceChanged() {
        for c in controllers { c.stateChanged() }
    }

    // The installed apps changed: every window told (each page checks them: shared/apps.ts).
    func pushApps() {
        let json = apps()
        for c in controllers { c.push(#"{"type":"apps","apps":"# + json + "}") }
    }
}

// Always full screen (MarginWindowController `tryFullScreen`): when a window that isn't in full screen is asked. Never
// before its first ask, nor while it's in or on its way in, nor once closed; only when macOS would take it (`ready`:
// Margin active, its window on the current Space), and not twice within `minGap`. And when it's looked at again if
// nothing else happens: 0.3 s, doubling, then every 5 s, for as long as it isn't in (hosted-only Margin is always full
// screen); from the start again once macOS would take it, and once it has been in.
struct FullScreenRetry {
    static let delays: [TimeInterval] = [0.3, 0.6, 1.2, 2.4, 5]
    static let minGap: TimeInterval = 0.25
    static let forwardGap: TimeInterval = 0.8
    static let forwardsMax = 3
    // How Margin is brought forward: both at once from the first time (its own activation alone isn't honoured on macOS
    // 14 and later for an app that isn't active: at its open on 2026-11-18 23:02 the second try, through LaunchServices,
    // was the one that worked, 0.9 s on), then each again.
    enum Forward: String { case activation = "by its own activation", launchServices = "through LaunchServices", both = "by its own activation and through LaunchServices" }
    private(set) var looks = 0
    private(set) var forwards = 0

    func shouldAsk(inFullScreen: Bool, entering: Bool, closed: Bool, firstAsked: Bool, ready: Bool, sinceLastAsk: TimeInterval) -> Bool {
        !inFullScreen && !entering && !closed && firstAsked && ready && sinceLastAsk >= Self.minGap
    }

    // The next look's delay.
    mutating func nextLook() -> TimeInterval {
        let delay = Self.delays[min(looks, Self.delays.count - 1)]
        looks += 1
        return delay
    }

    // While macOS wouldn't take it: whether Margin and its window are brought forward now (macOS then shows the Space
    // the window is on), and how. 0.8 s apart and three times at most until it has been in: Margin opened and left for
    // another app's full-screen Space never takes that app's keys look after look.
    mutating func forward(sinceLast: TimeInterval) -> Forward? {
        guard forwards < Self.forwardsMax, sinceLast >= Self.forwardGap else { return nil }
        forwards += 1
        return .both
    }

    // macOS would take it now, after a wait: the looks from the shortest delay again.
    mutating func takeable() { looks = 0 }

    mutating func entered() { looks = 0; forwards = 0 }
}

// `frames` of the display's frames from now in `view`'s window (its display link), then `done`, once; at most `cap`.
@MainActor final class FrameWait: NSObject {
    private var link: CADisplayLink?
    private var left: Int
    private var done: (() -> Void)?
    private static var waiting: Set<FrameWait> = [] // (kept until done)

    static func after(_ frames: Int, in view: NSView, cap: TimeInterval, _ done: @escaping () -> Void) {
        let w = FrameWait(frames: frames, done: done)
        waiting.insert(w)
        let link = view.displayLink(target: w, selector: #selector(tick(_:)))
        link.add(to: .main, forMode: .common)
        w.link = link
        DispatchQueue.main.asyncAfter(deadline: .now() + cap) { [weak w] in w?.finish() }
    }

    private init(frames: Int, done: @escaping () -> Void) {
        left = frames
        self.done = done
    }

    @objc private func tick(_ link: CADisplayLink) {
        left -= 1
        if left <= 0 { finish() }
    }

    private func finish() {
        link?.invalidate()
        link = nil
        Self.waiting.remove(self)
        let d = done
        done = nil
        d?()
    }
}

// The fingers' moves over Margin's UI since their touch (`MarginWindowController.wheelPhase`): sums, count, and the last
// 150 ms of them (when, in seconds since the system started, and the sideways sum by then).
struct WheelMoves {
    var dx = 0.0, dy = 0.0, count = 0
    var tail: [(at: TimeInterval, dx: Double)] = []
    mutating func add(at: TimeInterval, dx: Double, dy: Double) {
        self.dx += dx
        self.dy += dy
        count += 1
        tail.append((at, self.dx))
        while let first = tail.first, at - first.at > 0.15 { tail.removeFirst() }
    }
}
