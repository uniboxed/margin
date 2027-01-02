// Margin's own windows (MarginWindow.swift; docs/WINDOWED-HOSTING.md): each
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
//   area (MarginWindow.pageRect, top left, points), redone as the window moves
//   or resizes, and as the page measures again (the sidebar shown or hidden,
//   another theme). With nothing hosted, its page area is the theme's launcher
//   (ui/host-app.ts) and nothing of the window is see-through.
// - Its `chrome`: the theme's drag regions. The window's buttons are the theme's own (`perform`: `window.close`,
//   `window.minimize`; `window.fullscreen` in a window that can be one), macOS's three out of sight (`syncButtons`).
// - Where it is: over the display's whole full-screen area, on Margin's own Desktop (`onDesktop`: OwnDesktop.swift; the
//   Dock, the menu bar and the strip at the top: DesktopLook.swift). On macOS before 27, where nothing is hosted, always in
//   full screen (decided 2026-11-15, `alwaysFullScreen`): shown only once it's in, asked again at each event that
//   can make it so and at a look of its own (`tryFullScreen`, `FullScreenRetry`), and nothing of Margin's leaves it.
// - Hosting (HostedSession.swift): the page draws its own layout with the sidebar docked and no launcher in the page area
//   (`pageHosted`, ui/host-app.ts), and the page area from that layout is the hosted window's placement. The hosted
//   window lies over the base and under the panel (`stand` puts them so, `settle` looks again until it holds), so the
//   theme's frame, the page card's rounded corners, the palette, menus and notices are simply drawn over the app. The page
//   area is a hole while a hosted window is shown and ready (`pageState` `shown`): the page draws nothing there, the
//   panel's background is clear and its ground is drawn around the hosted window's bounds (`ground`), and the pointer goes
//   through to the app (`slot`, PassThrough.swift: decided on pointer moves only), but for what the theme draws over the
//   page area (`hits`). While an item is opened, made ready or placed again (`loading`) the page card is opaque, with the
//   theme's loader, and the pointer is Margin's: whatever the engine does meanwhile is behind it. Nothing shown (`empty`):
//   the launcher. Another window of an app shown (its settings, a dialog) is let in front until it's gone (`yield`).
// - Margin's UI never makes the hosted app inactive (2026-11-17: Messages flickering between its
//   active and inactive look at every use of the sidebar). A press in the panel leaves the hosted app the active app; once
//   it's over the keys go back to that app (`afterPress`: a press in a non-activating panel moves the keyboard to Margin
//   without making it active, DECISIONS.md 2026-11-08). A field of Margin's that wants the keys (the page's `focus`: the
//   palette, a rename, an editor) makes the panel key without making Margin active (`takeKeys`), the web view its first
//   responder; when it lets go, the panel lets go of them and the hosted app gets them back (`keysBack` →
//   `onFieldClosed`). Margin is made active only where it must be (a press in its launcher with nothing hosted, a picker
//   of its own), each time through `activate` (said, and counted: `activations`).
//   While a hosted Safari tab loads, the theme's own loading bar on the page card's edge shows for that item
//   (`setLoadingTabs`).
// - The three buttons and the corners of what's shown are painted over in the app's own colours (`updateButtonCovers`,
//   private/AppColorFill.swift), wherever its window is: before it moves, while it moves, and after.
// - The sidebar's edge or a divider dragged: the hosted windows follow (HostedSession.swift), and the panel draws the ground
//   between them (`followsPage`).
// - MarginWindows: every such window, the menu bar's actions (to the key one),
//   and the source's changes passed to each.

import AppKit
import Carbon.HIToolbox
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

// Where Margin's windows get their spaces (the library's, LibraryWindowSource). `stateText(window:)`: the whole state as
// its JSON text, in the shape pages draw (types/margin.d.ts State, as shared/stored.ts fromStorage gives it), pushed as
// it is; `spaceTheme(window:)`: the theme of the space that window shows (nil: none of its own); `spaceAppearance(window:)`:
// that space's own light or dark (its background's; nil: the system's); `perform`: a request
// of the UI's (its `send` type and payload, or a `perform` name and argument), the window's id in the payload as
// `windowId`, answered as the page's request is (`{ ok, result }` or `{ ok: false, error }`; nil: done,
// `{ ok: true, result: true }`); `onChange`: the state changed. `icons` false: the state without its site icons
// (`favicons`), most of its size and seldom changed: a page that has those of `iconsRev` keeps them (ui/host-app.ts).
protocol MarginWindowSource: AnyObject {
    func stateText(window: Int?) -> String
    func stateText(window: Int?, icons: Bool) -> String
    var iconsRev: Int { get }
    func spaceTheme(window: Int) -> String?
    func spaceAppearance(window: Int) -> SpaceAppearance?
    // Whether a private window's page may ask `name` (the core's list: session/private_window.rs).
    func mayPrivately(window: Int, _ name: String) -> Bool
    @discardableResult func perform(_ type: String, _ payload: JSONObject) -> JSONObject?
    var onChange: (() -> Void)? { get set }
}
// (A source that never says its icons apart.)
extension MarginWindowSource {
    func stateText(window: Int?, icons: Bool) -> String { stateText(window: window) }
    var iconsRev: Int { 0 }
    func mayPrivately(window: Int, _ name: String) -> Bool { false } // (one that knows of none: nothing)
}

final class MarginWindowController: NSObject, OverlayPageOwner, NSWindowDelegate, WKNavigationDelegate {
    struct Options {
        var onDesktop = false // an ordinary window on a Desktop, over the whole display (never full screen)
        var isPrivate = false // a private window (⇧⌘N): Margin's look over private pages only, dark, nothing of it kept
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
    var panel: MarginPanel { homePanel }
    weak var owner: MarginWindows?
    private let pages: OverlayPages
    private let options: Options
    var isPrivate: Bool { options.isPrivate }
    private let catcher = CatchView(frame: .zero)
    let paneFill = PaneFill(frame: .zero) // (the tests read it)
    let appCorners = AppColorCorners(frame: .zero) // the page's corners a shown app's window is too round for (the tests read it)
    let cardCorners = CardCorners(frame: .zero) // a preview card's lower corners, its window square there (the tests read it)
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
    var isShownAndDrawn: Bool { isReady && isShown }
    var isMeasured: Bool { layout.map { MarginWindowGeometry.measuredAt($0, window.frame.size) } ?? true } // its page drawn at the size it has now
    // The one of Margin's Desktops it's on (OwnDesktop `all`): its own, but where macOS had none to give.
    var desk = 0
    // Opened by ⌘N from this window (its id: the space it opens on, the core's window_space.rs); nil: none said.
    var openedFrom: Int?
    var wasOn: (space: String, more: Bool)?
    // Its palette opened once its page is drawn (a new window of ⌘N: `MarginWindows.openNew`).
    var opensPalette = false
    // What a menu asked for with no window there, told to this one's page once it's drawn.
    private var onceDrawn: [String] = []
    func runOnceDrawn(_ action: MarginMenuAction) {
        if !isReady, case .page(let json) = action.effect { onceDrawn.append(json) } else { run(action) }
    }
    func goOnceDrawn(space n: Int) {
        pushOnceDrawn(#"{"type":"command","name":"space-index","index":\#(n)}"#)
    }
    func pushOnceDrawn(_ json: String) {
        if isReady { push(json) } else { onceDrawn.append(json) }
    }
    // Replies to what its page asked for before it was drawn, told once it is (and kept nowhere after).
    private var repliesOnceDrawn: [String] = []
    func replyOnceDrawn(_ json: String) {
        if isReady { push(json, kept: false) } else { repliesOnceDrawn.append(json) }
    }
    private(set) var isShown = false
    private var asked = false // its page asked for its hello: pushes reach it
    private(set) var hasTabSelection = false // several rows picked in its sidebar: Close Tab closes them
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
    private(set) var toolbarShown: Bool? // in the theme it draws (nil: none to show or hide): the View menu's words
    // A field of Margin's wants the keys (its page's `focus`: the palette, a rename, an editor, a menu or prompt open),
    // as the core keeps it (core/page/press.rs).
    var pageWantsKeyboard: Bool { core.fieldKeys }
    private var themeSent: String?
    var askTheme: String? { wornSent ?? look?.theme }
    private var wornSent: String? // (its name: two made of one built-in are the same package)
    private var stateSent: (state: String, windows: String, icons: Int)? // (without the icons; nil: none, all of it said again)
    private var stateWaits = false // (`stateChanged`)
    // What was pushed into the page, the last 50 (the tests read it), and how many in all: a large push only as its
    // head (`pushedNote`).
    private(set) var pushed: [String] = []
    private(set) var pushes = 0
    // The source's requests from this window (the tests read it).
    private(set) var asks: [String] = []
    // Hosting another app's window in its page area (setHosting).
    var hosting: Bool { core.read.hosting }
    private var hostingLayoutSaid: String? // the last layout logged while hosting (numbers only)
    // The hosted window shown in the page area (the engine's host in this window's Space), this window in front of it.
    var hosted: Int? { let r = core.read; return r.has_hosted ? Int(r.hosted) : nil }
    // Its bounds by the window server (top left; nil: unread), read when it's shown or placed: the shell's private call
    // where it has one (MarginWindows `hostedBounds`), else CGWindowList. A test's stand-in reads its own.
    var hostedBounds: (Int) -> CGRect? = { MarginWindowController.serverBounds($0) }
    // (Asked of the window server once for all that's drawn in one step of a drag: `stepHole`.)
    private var stepBounds: [Int: CGRect?]?
    private func boundsNow(_ number: Int) -> CGRect? {
        if let known = stepBounds?[number] { return known }
        let its = hostedBounds(number)
        stepBounds?[number] = .some(its)
        return its
    }
    // Its own corners as the window server draws them (top-left, top-right, bottom-right, bottom-left; nil: unread,
    // square): the hole is rounded with them where its corners are the window's (the core's, page `set_hosted_corners`).
    // The shell's private call (PrivateCalls.swift `cornerRadii`); none in a test unless it gives its own.
    var hostedCorners: (Int) -> [CGFloat]? = { _ in nil }
    private var hostedFrame: CGRect? { let r = core.read; return r.has_frame ? CGRect(r.frame) : nil }
    // The preview card page as its page draws it (the theme's <m-preview-page>, top-left screen points), nil: none drawn.
    private(set) var cardRect: CGRect?
    private var cardRadius: CGFloat = 0 // how round the theme's card draws that page's corners
    private var cardAbove: CGFloat = .infinity // how much of Margin's own is right above it, for its window's title bar to lie under
    // How much of that title bar (`title` high) lies above the card: all of it, or what leaves as much in the card as its round
    // corners need (drawn over there, `updateWindowAppGround`).
    func cardRoom(_ title: CGFloat) -> CGFloat { cardAbove >= title ? title : max(0, min(cardAbove, title - cardRadius - 1)) }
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
        case empty, loading, shown, elsewhere, minimized, outside, failed
        init(code: UInt8) {
            switch code {
            case 1: self = .loading
            case 2: self = .shown
            case 3: self = .elsewhere
            case 4: self = .minimized
            case 5: self = .outside
            case 6: self = .failed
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
    func setOutside(_ label: String?, app: String?, why: String?) {
        guard core.setOutside(label, app: app, why: why) else { return }
        settlePage()
    }
    func setFailed(_ label: String?, app: String?, why: String?) {
        guard core.setFailed(label, app: app, why: why) else { return }
        settlePage()
    }
    // Its item in another Margin window now (margin-core session/elsewhere.rs `arrived`): its card. Whole under that one on
    // its display, its page isn't told and stays as it was drawn, its item's place open: nothing of it is seen meanwhile,
    // and in use again it's there at once, with no card or loader to draw away first.
    private var untold = false, asLeft = false
    func leave(_ label: String?, app: String?) {
        untold = label != nil && owner?.over(self) != nil
        self.yield(to: nil) // (a second window of its app's let in front of it: that it's gone is told the window hosting now)
        setElsewhere(label, app: app, picture: nil)
        setHosted(nil)
        setShowing(nil, app: nil, pace: .usual)
        setHosting(false)
        if untold, holeKept { holeKept = false; updateHole() } // (not said a moment later instead)
        (untold, asLeft) = (false, untold)
    }
    // Brought in front by the person's own open of an app it hosts (margin-core session/outside.rs `bring_forward`): the
    // window server's front process with this window its key one, as a click on it would make it (AppKit's own
    // activation is refused while another app is the active one, the person having acted elsewhere: seen 2026-11-28),
    // so macOS shows its Space; AppKit's as the fallback.
    func bringToFront() {
        let why = "an app it hosts opened by the person"
        guard !isClosed else { return }
        // (Another of Margin's in use on its Desktop, a normal one as a page opens in the private one: this one in its place.)
        if options.onDesktop, let owner, owner.front !== self { owner.uses(self) }
        guard !options.harness else { return }
        if owner?.takeFront(window.windowNumber) == true {
            activations.append(why)
            if activations.count > 50 { activations.removeFirst(activations.count - 50) }
            Diagnostics.note("Margin's window \(id): Margin made the front app: \(why)")
        } else {
            orderIn()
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
    var waits: Bool { graceTimer != nil } // (what it shows is on its way, what's drawn kept until it's there)
    private(set) var pageStates: [String] = [] // each state the page was told, in order, the last 200 (the tests read it)
    // Where the hosted window shows through (the window server's coordinates, top left): the hole. Nil: nothing does.
    var hole: CGRect? { let r = core.read; return r.has_hole ? CGRect(r.hole) : nil }
    // Where the pointer goes through to the hosted window (PassThrough.swift), made with the hole (updateHole); nil
    // while nothing shows through (the launcher, the loader: the pointer is Margin's everywhere).
    private(set) var slot: Slot?
    // The items loading as the page was last told (the UI's numbers).
    private(set) var loadingTabs: [Int] = []
    // The ground's colour while hosting: the colour around the page card (the theme's frame), around the hosted window
    // and under the loader; nil: the window's own background (nothing hosted, a theme that says no colour). The core's,
    // as its last placing of the holes left it.
    var pageGround: NSColor? { let r = core.read; return r.has_ground ? NSColor(r.ground) : nil }
    let ground = WindowGroundView(frame: .zero)
    // In front of what it hosts (keepFront): how, another app's window it lets in front, and what was done
    // (the tests read the counts). The window server's word on a window's level (the dev hook's line); a test's stand-in
    // answers its own. Whether its window is on the current Space, and the clock (a test's stand-ins for both).
    // (The core's: core/page/front.rs.)
    var mechanism: FrontMechanism { core.read.mechanism == 1 ? .order : .level }
    var serverLevel: (Int) -> Int? = { MarginWindowController.serverLayer($0) }
    // The window server's word, else AppKit's. (Its base alone on the Desktop shown was taken along there, `floats`: Margin came back in
    // front of the person's own Desktop, 2026-12-25. The panel, always its own Desktop's, tells.)
    var isSeen: Bool {
        guard options.onDesktop, !options.harness, let own = owner?.own, own.all[desk] != nil, own.there, panel.isVisible else { return sees(window) }
        // (With another of Margin's Desktops shown it's none of that one's, wherever macOS has it: brought back all together from ⌘H it was
        // ordered in there, on its way to its own by then, and macOS went along, 2026-12-30.)
        return own.isShown(desk) ? sees(window) || sees(panel) : owner?.several != true && sees(window) && sees(panel)
    }
    private func sees(_ w: NSWindow) -> Bool {
        guard options.onDesktop, !options.harness, let its = owner?.isShown(w.windowNumber) else { return w.isOnActiveSpace }
        return its
    }
    lazy var onCurrentSpace: () -> Bool = { [weak self] in
        guard let self else { return false }
        return self.options.harness || self.isSeen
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
        window = MarginWindow(frame: frame, harness: options.harness, singleSpace: options.singleSpace, onDesktop: options.onDesktop)
        StartTrace.mark("its window being made")
        let ahead = options.harness ? nil : pages.takesAhead()
        webView = ahead?.view ?? pages.makeWebView(size: frame.size)
        loadedAhead = ahead?.asked
        StartTrace.mark("its web view made")
        homePanel = MarginPanel(frame: frame, harness: options.harness)
        // (Its Desktop's own, as the window under it: `floats`. And Mission Control has Margin with its sidebar then.)
        if options.onDesktop { homePanel.collectionBehavior = [.managed, .fullScreenAuxiliary, .ignoresCycle, .canJoinAllApplications] }
        super.init()
        // (The base draws nothing: an empty, clear content view. Everything drawn is in the panel.)
        let base = NSView(frame: NSRect(origin: .zero, size: frame.size))
        base.wantsLayer = true
        base.layer?.backgroundColor = .clear
        window.contentView = base
        panel.base = window
        window.pressed = { [weak self] in self?.stand() }
        panel.lostKey = { [weak self] in self?.panelLostKeys() }
        panel.gotKey = { [weak self] in if let self { owner?.keyed = id } }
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
        appCorners.frame = content.bounds
        appCorners.autoresizingMask = [.width, .height]
        content.addSubview(appCorners)
        ground.frame = content.bounds
        ground.autoresizingMask = [.width, .height]
        content.addSubview(ground)
        paneFill.frame = content.bounds
        paneFill.autoresizingMask = [.width, .height]
        content.addSubview(paneFill)
        cardCorners.frame = content.bounds
        cardCorners.autoresizingMask = [.width, .height]
        content.addSubview(cardCorners)
        webView.frame = content.bounds
        webView.autoresizingMask = [.width, .height]
        content.addSubview(webView)
        panel.contentView = content
        // (Its first responder said: else AppKit goes to the "next" view as the panel first has the keys, and WebKit then
        // focuses the page's first button, the window's close one.)
        panel.initialFirstResponder = webView
        panel.makeFirstResponder(webView)
        window.locksFullScreen = options.alwaysFullScreen
        if options.isPrivate {
            (window.appearance, panel.appearance) = (Self.privateDark, Self.privateDark)
            named(nil)
        }
        window.hideButtons()
        if enteringFirst { setAlpha(0) }
        window.delegate = self
        // Said, not left to the default (which passes the pointer through fully transparent pixels). The base takes
        // the mouse only windowed (its edges, a resize: `pointerMoved`).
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
        panelOcclusion = NotificationCenter.default.addObserver(forName: NSWindow.didChangeOcclusionStateNotification, object: panel, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, !self.isClosed else { return }
                self.visibilityChanged(self.visible() ? "its UI on screen" : "its UI hidden")
                // (Seen with its own Desktop gone: taken away from another one, and that changes no Space.)
                if self.visible(), self.owner?.own?.isGone == true { self.owner?.placed() }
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
            guard let self else { return }
            // (Asked for already: what it has said by now, in a turn of its own as it'd have come.)
            if let at = loadedAhead {
                loadAsked = at
                return DispatchQueue.main.async { [weak self] in if let self, !isClosed { pages.bridge.hears(webView) } }
            }
            pages.bridge.hears(webView)
            StartTrace.mark("its page asked to load")
            loadPage()
        }
        guard !options.harness else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + options.showWithin) { [weak self] in self?.showByItself() }
    }
    // Shown because its page is drawn or its time has come, not because the person asked for it: not back from ⌘H, nor in front
    // of the app, or the other window of Margin's, they've gone to since it was first seen.
    private func showByItself() {
        guard owner?.hidden != true, !(isShown && owner?.isAside(self) == true) else { return }
        if isShown, options.onDesktop, let desktop = owner?.desktop, !desktop.marginFront(), !desktop.heldFront() { return }
        show()
    }

    func show() {
        pageIn("shown")
        guard !options.harness, !isClosed, owner?.quitting != true else { return }
        // Always full screen: shown only once it's there (`enterFirst`), and once its page is drawn at that size
        // (`revealIfDrawn`). Still not in after `fullScreenWithin`: shown as it is (said), and still asked until it's in.
        if options.alwaysFullScreen, !isFullScreen { return enterFirst("its page drawn, or its time to be shown") }
        // (In full screen, its page not drawn at its size yet: this show comes once it's shown, `reveal`.)
        if revealing {
            showAfterReveal = true
            return revealIfDrawn()
        }
        if !isShown { Diagnostics.note("Margin's window \(id) shown\(isReady ? "" : " (its page not drawn yet)")") }
        let again = isShown
        isShown = true
        setAlpha(1)
        owner?.windowThere()
        // (Opened again over the page it shows, on the Desktop: macOS has made Margin the active app by now, and the keys
        // may be on their way back to that page: made the active app once more, Margin took them from it again.)
        if options.onDesktop, again, hosted != nil, pageState == .shown { return cameBack(asked: true) }
        if options.onDesktop {
            if again, !isSeen { owner?.comesUp(to: self) }
            owner?.uses(self)
        }
        orderIn()
        attachPanel("shown")
        activate("shown (opened by hand, or again)")
        shownKeys()
        keepFront()
        syncButtons()
        // (Opened again over the app it shows: Margin is the active app now, and nothing else gives that app its keys back.
        // The real Mac, 2026-12-22: typing went nowhere until a click in it.)
        lookBack(looks: Self.openedLooks)
    }

    // Its first entry into full screen, see-through, once: asked as its page's script starts (its first hello), so
    // macOS's slide comes while the page draws (issue #32: the slide began about 1.4 s after the process started,
    // after the page had drawn; asked at its hello, about 0.45 s sooner, the page's own drawing then under the slide).
    // Or when it's drawn, or its time to be shown has come, if that's first.
    private func enterFirst(_ why: String) {
        guard enteringFirst, !options.harness, !isClosed, !isFullScreen, !firstAsked, owner?.quitting != true, owner?.hidden != true else { return }
        if let own = owner?.own, own.arriving { own.whenThere { [weak self] in self?.enterFirst(why) }; return }
        firstAsked = true
        Diagnostics.note("Margin's window \(id): into full screen before it's seen (\(why))")
        // Asked before it's ever ordered in: macOS makes its full-screen Space at once and the window zooms into it,
        // nothing of it on the Desktop first. Ordered in first (see-through), Margin's activation had Stage Manager
        // move the person's windows aside into its strip before the slide (2026-11-25). AppKit takes the ask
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
        sayWindows()
        setAlpha(1)
        isShown = true
        owner?.windowThere()
        syncButtons()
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
            guard options.onDesktop || window.styleMask.contains(.fullScreen), window.isVisible, let screen = window.screen,
                  (options.onDesktop || MarginWindowGeometry.fullScreenArea(screen).size == window.frame.size) else { return }
        }
        // WebKit can suspend animation frames in an unordered panel. Only join the already ordered
        // parent, still invisible, never order the base onto the desktop to start drawing.
        if !panelHeld { attachPanel("drawing its first full-screen frame") }
        guard panelHeld, panel.isVisible else { return }
        revealMark = probeFirstFrame()
    }
    // The size its page's first drawing was in a frame at, as its page said with its readiness (nil: no frame came then).
    private var drewAt: CGSize?
    // That was the size it's shown at: no other drawing to ask for, only what it was told since to wait for. (Asked for all the
    // same until 2026-12-28, two frames more behind all the page does once it has drawn: 110 to 340 ms on a large library.)
    private var drewWhole: Bool { atLaunchSize && drewAt == webView.bounds.size }

    private func probeFirstFrame() -> UInt64? {
        let before = drawnMark
        StartTrace.mark("its first frame at that size asked for")
        pushLayout(pageStateJSON)
        return drawnMark > before ? drawnMark : nil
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
            if drewWhole { StartTrace.mark("its first drawing was at that size already") }
            revealMark = drewWhole ? drawnMark : probeFirstFrame() ?? 0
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
    // Margin quits: seen no more, its windows still there for what's left to do.
    func vanish() {
        for w in [window, panel, band].compactMap({ $0 as NSWindow? }) { w.alphaValue = 0; w.ignoresMouseEvents = true }
    }
    private func reveal() {
        guard revealing, owner?.quitting != true else { return } // (quitting: out of sight for good, `vanish`)
        revealing = false
        revealMark = nil
        isShown = true
        owner?.windowThere() // (its Desktop later than its time to be shown: `show` had come and gone, and all Margin holds stayed hidden)
        settle() // (the strip over the menu bar with it: it came as something else next stirred, up to 0.7 s later, 2026-12-23)
        setAlpha(1)
        if owner?.asWindow == true { panel.invalidateShadow() } // (round the corners of what's drawn by now)
        StartTrace.done("its window shown, its page drawn at its full-screen size")
        Diagnostics.note("Margin's window \(id) shown, in full screen")
        // (A new window's command bar open by now: what's typed goes into it from here on, not from its time to be shown on.)
        if options.onDesktop, owner?.front === self { shownKeys() }
        if showAfterReveal {
            showAfterReveal = false
            showByItself()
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
        if a == 1, isFullScreen { window.restoreButtons() }
    }

    // The panel over this window, its child, at its frame and level (what AppKit keeps: in its Space, moving with it,
    // ordered right above it). Asked again after every full-screen change and Space change: made its child again if
    // it isn't any more, ordered in again if it's out, and, on screen while this window is on the current Space but
    // not itself, taken out and made its child again so it joins this window's Space (said: none of these is expected).
    func attachPanel(_ why: String) {
        defer { syncBackdrop(why) }
        // (Its page out while it was hidden, and it's visible now: back in, whatever told it. The occlusion change does too.)
        if pageOut, visible() { pageIn(why) }
        guard !isClosed, window.isVisible || options.harness else { return }
        if enteringFirst || revealing { setAlpha(0) }
        let frame = interfaceFrame
        if panel.frame != frame { panel.setFrame(frame, display: false) }
        if !options.onDesktop, panel.level != window.level { panel.level = window.level }
        if panel.alphaValue != window.alphaValue { panel.alphaValue = window.alphaValue }
        if options.onDesktop { // (its own window: a child's order moves its parent too, and the base goes under the apps)
            if !panel.isVisible { panel.orderFront(nil) }
            stand()
            return
        }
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
        backdropCheck &+= 1
        guard backdropOff == nil, !options.onDesktop else { return } // (on the Desktop the base is the ground)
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
        sidebarResizing(false)
        graceTimer?.invalidate()
        retryTimer?.invalidate()
        isClosed = true
        buttonCovers.removeAll()
        hoverLink?.invalidate()
        hoverLink = nil
        watchPointer()
        pageOutTimer?.invalidate()
        pageOutTimer = nil
        cover.endNow()
        if let panelOcclusion { NotificationCenter.default.removeObserver(panelOcclusion) }
        panelOcclusion = nil
        pages.bridge.unregister(webView)
        pages.forget(webView)
        webView.navigationDelegate = nil
        webView.stopLoading()
        window.delegate = nil
        if homePanel.parent != nil { window.removeChildWindow(homePanel) }
        homePanel.orderOut(nil)
        band?.close()
        band = nil
        plates.values.forEach { $0.close() }
        plates = [:]
        if let b = backdrop { takeOutBackdrop(b); b.orderOut(nil) }
        owner?.hidesBars()
    }

    func close() {
        teardown()
        panel.close()
        backdrop?.close()
        window.close()
    }

    // ---- the page area ----

    private var interfaceFrame: CGRect { window.frame }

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
    // (None as an ordinary window: its page area is the window's own then, not a display's cut short by something.)
    private var displayFrame: CGRect? { owner?.asWindow == true ? nil : window.screen.map { ScreenGeometry.appKitRect($0.frame) } }

    // ---- hosting another app's window in its page area (HostedSession.swift) ----

    // On: its page draws its own layout with the sidebar docked and no launcher in the page area (`pageHosted`), its
    // page area the hosted window's placement. Off: the theme's launcher there again. Its width and its size
    // constraints never change for it (the hosted window is a member of its Space under it, not a tile).
    func setHosting(_ on: Bool) {
        guard let hadVisible = core.setHosting(on) else { return }
        // (One of Margin's own pages, or the launcher, where a window was: the hole stays until it's drawn there. Closed with the page
        // area's layout, before the state's own change below, the bare ground was seen for a frame, 2026-12-29.)
        let covers = !on && pageState == .shown && keepsHole
        if covers { holeKept = true }
        defer { if covers { letHoleGo() } }
        if on {
            let display = options.onDesktop ? nil : window.screen.map { MarginWindowGeometry.fullScreenArea($0) }
            let area = display ?? contentFrame
            Diagnostics.note("Margin's window \(id): hosting in its page area (the display's full-screen area \(Int(area.width))×\(Int(area.height)))")
            fitPanel("hosting")
        } else {
            // (What it hosted and its loaders forgotten by the core.)
            sayHostedFrame()
            if hadVisible { visibleHosts = []; sayHostedFrames() }
            fitPanel("hosting nothing")
            Diagnostics.note("Margin's window \(id): hosting nothing: its launcher in the page area again")
        }
        together {
            pushLayout(PageCore.pushMessage(.pageHosted, on: on))
            saySlides()
            updatePage()
            settlePage()
        }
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
        while holeKept { try? await Task.sleep(for: .milliseconds(4)) }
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
        // (Said again for the window it has: it was moved back where it belongs: its bounds again.)
        switch core.setHosted(number) {
        case .same: return
        case .moved: return hostedMoved()
        case .changed: break
        }
        // (The base under it before its hole opens: another app's window of the Desktop was seen through it, 2026-12-23. None any
        // more: over it once what its page draws there instead is on the screen, `letHoleGo`.)
        if options.onDesktop {
            if number != nil || pageState != .shown || !keepsHole { stand() }
            DispatchQueue.main.async { [weak self] in self?.settle() }
        }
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
        let covers = json != "[]" && keepsHole
        guard core.setPanesCover(json) else { return }
        if covers { holeKept = true }
        defer { if covers { letHoleGo() } }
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

    // A shown window isn't where it was: drawn round where it is now, on the screen at once (HostEngine `minds`).
    func windowMoved(_ number: Int) {
        guard !isClosed, number == hosted || visibleHosts.contains(where: { $0.window == number }) else { return }
        if followingPage { return followedFrame(number) }
        hostedMoved()
        CATransaction.flush()
    }
    // A press on its way to a shown window, another app or a window of its own in front till now: this window's panel over it
    // already, not once macOS has said whose turn it is (it had come in front of the panel for some frames).
    func windowPressed(_ number: Int) {
        if number == hosted || visibleHosts.contains(where: { $0.window == number }) { pressedAt = ProcessInfo.processInfo.systemUptime }
        guard !options.harness, !isClosed, isShown, inView, panel.level == .normal, number == hosted || visibleHosts.contains(where: { $0.window == number }), owner?.over(self) == nil,
              landsHere(ScreenGeometry.topLeftPoint(NSEvent.mouseLocation), only: number) else { return } // (what lies over it isn't what's pressed)
        panel.level = FrontMechanism.raised
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in self?.settle() }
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
        if followingPage, !changed { return holeSoon() }
        readVisible()
        if changed { Diagnostics.note("Margin's window \(id): \(list.isEmpty ? "one hosted window again" : "\(list.count) hosted windows visible (\(list.map { "\($0.window) \($0.role.rawValue)\($0.focused ? " focused" : "")" }.joined(separator: ", ")))")") }
        // (Not while they're on their way in front: the split's own lines wait for that, `coming`.)
        if !followingPage, coming == .no { sayHostedFrames() }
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
    // A split's panes kept in it whose window didn't open (their items), and why (margin-core session/failed.rs, by item):
    // its page draws that in their boxes, with what helps (behaviors/split.ts). Said when it changes, and in each hello.
    private(set) var panesUnopened: [String] = []
    private var paneWhys: [String: String] = [:]
    func setPanesUnopened(_ items: [String], whys: [String: String]) {
        guard items != panesUnopened || whys != paneWhys else { return }
        (panesUnopened, paneWhys) = (items, whys)
        pushLayout(#"{"type":"paneUnopened","items":"# + panesUnopenedJSON + "}")
    }
    // (An item alone, or `[item, why]`.)
    var panesUnopenedJSON: String {
        "[" + panesUnopened.compactMap { item in
            guard let id = jsonString(item) else { return nil }
            return paneWhys[item].flatMap { jsonString($0) }.map { "[\(id),\($0)]" } ?? id
        }.joined(separator: ",") + "]"
    }
    // A pane whose page's window has its browser's toolbar in it, and the least that window takes then (HostEngine `widens`; none:
    // no more): it opens to fit by itself meanwhile (behaviors/split.ts). A moment's: in no hello.
    func setPaneOpens(_ needs: [String: CGSize]) {
        pushLayout(#"{"type":"paneOpens","items":"# + Self.minimums(needs).json + "}")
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
        for v in visibleHosts {
            guard let b = boundsNow(v.window) else { continue }
            // (Followed, a window takes its new place before its new size: never open where it only passes.)
            let on = followingPage ? goingTo[v.window].map(b.intersection) ?? b : b
            frames[v.window] = on.isEmpty ? b : on
        }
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
        if changedSlot { slot = core.slot; slot?.beyond = beyond }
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
              options.harness || window.isVisible, onCurrentSpace(), owner?.over(self) == nil else { return nil }
        var panes: [PaneClickScene.Pane] = []
        for h in paneHoles {
            guard let pid = paneOwners[h.window] ?? hostedPid(h.window) else { continue }
            paneOwners[h.window] = pid
            panes.append(PaneClickScene.Pane(rect: h.rect, pid: pid, window: h.window, card: h.card, under: visibleHosts.contains { $0.window == h.window && $0.under }))
        }
        if paneOwners.count > 8 { paneOwners = paneOwners.filter { k, _ in paneHoles.contains { $0.window == k } } }
        guard !panes.isEmpty else { return nil }
        let own = [window.windowNumber, panel.windowNumber, backdrop?.windowNumber ?? 0].filter { $0 > 0 }
        return PaneClickScene(panes: panes, focused: visibleHosts.first { $0.focused }?.window, slot: slot, marginWindows: own, fieldHasKeys: pageWantsKeyboard)
    }
    // Its panel as the press tap reads it (docs/SIDEBAR-PRESS.md; PaneClickTap.swift `PanelPress`): while it hosts, on
    // screen in the current Space, with what the core decides a press's way with (its content, slot, window controls,
    // full screen, and whether a press on Margin's UI leaves the keyboard where it is now: an app shown, no field of
    // Margin's). Nil otherwise. Published as `paneScene` is (each change of the holes, a field's keys, the Space).
    var panelScene: PaneClickScene.Panel? {
        // (Another window of Margin's over this one: presses on that one's sidebar went to this one, out of sight.)
        guard hosting, !isClosed, options.harness || window.isVisible, onCurrentSpace(), panel.windowNumber > 0, owner?.over(self) == nil else { return nil }
        return PaneClickScene.Panel(window: panel.windowNumber, pid: ProcessInfo.processInfo.processIdentifier, content: MarginWindowGeometry.content(of: panel.frame),
                                    slot: slot, controls: controls, fullScreen: isFullScreen, keysStay: core.keysStay)
    }
    // The apps' windows it shows, each to stay where Margin put it (StayPut.swift). Published as `panelScene` is.
    var stayScene: [PaneClickScene.Stay] {
        guard hosting, !isClosed, options.harness || window.isVisible, onCurrentSpace(), let owner, let its = owner.staysPut, owner.over(self) == nil else { return [] }
        let holes = visibleHosts.count > 1 ? paneHoles.map { ($0.window, $0.rect) } : hosted.flatMap { n in hole.map { [(n, $0)] } } ?? []
        return holes.compactMap { number, hole in
            guard let app = its(number) else { return nil }
            // (Where Margin wants it, not where it's read to be: what a pull has moved was read a few ms later, and taken for
            // Margin's own new place for it: the window went on with the pull.)
            let frame = app.asked ?? (number == hosted ? hostedFrame : visibleHosts.first { $0.window == number }?.frame)
            // (Its three buttons are in the middle of its title bar, or of the toolbar that is one with it.)
            let buttons = (buttonCovers[number]?.buttons ?? knownButtons[number]?.buttons).flatMap { Self.titleButtonArea($0) }
            return .init(window: number, pid: app.pid, app: app.app, hole: hole, frame: frame ?? hole,
                         bar: buttons.map { min(64, max(28, 2 * $0.midY)) } ?? 32, sizes: app.sizes, asks: app.asks, page: app.page)
        }
    }
    // A card open (one of the visible hosts is one): its content's hole, nil: none.
    private var cardHole: CGRect? { visibleHosts.contains { $0.role == .card } ? slot?.holes?.first : nil }

    // The hosted window follows a drag of the sidebar's edge live (the engine's tiles): the hole is the page area as it
    // is meanwhile (its window a frame behind at most), its bounds read again once it's over.
    private var followingPage: Bool { core.read.following }
    // The same drag, the window following it or not: a small app's stays where it is till it's over, and what's drawn round it
    // has the page area's new size at once all the same.
    private var pageDragged: Bool { followingPage || hosted != nil && owner?.isDragged() == true }

    // A followed frame landed (HostEngine `liveFrameLanded`): the hole placed again where the window is now; a split's,
    // every pane's (a tick's tiles landed, before its freeze lets go: the windows and their holes seen together).
    func followedFrame(_ number: Int) {
        guard followingPage, visibleHosts.isEmpty ? hosted == number : visibleHosts.contains(where: { $0.window == number }) else { return }
        holeSoon()
    }
    // Each window's step is told by several ways (asked for, there, its bounds read), and a split has up to four of them: the
    // holes were cut 20 times for one frame of a divider's drag, and the windows came at 20 frames a second (2026-12-24). So
    // while they follow it's once for all that was told by then, on the screen at once, and no sooner than half a frame later.
    private var holeAsked = false, holeAt = 0.0, holeNow = false
    private func holeSoon() {
        guard !holeAsked else { return }
        holeAsked = true
        DispatchQueue.main.asyncAfter(deadline: .now() + max(0, holeAt + 0.007 - now())) { [weak self] in
            guard let self, holeAsked else { return }
            stepHole()
        }
    }
    private func stepHole() {
        holeAsked = false
        guard !isClosed else { return }
        (holeNow, stepBounds) = (true, [:])
        if !visibleHosts.isEmpty { readVisible() }
        updateHole()
        (holeNow, stepBounds) = (false, nil)
        CATransaction.flush() // (with the windows, not at the end of the turn)
        holeAt = now()
    }
    // A step of the drag, all its windows about to be asked for: drawn round where they are and where they go, once.
    func windowsGo(_ list: [(window: Int, frame: CGRect)]) {
        guard !isClosed, followingPage else { return }
        var any = false
        for (number, frame) in list where number == hosted || visibleHosts.contains(where: { $0.window == number }) {
            any = true
            goingTo[number] = frame
            // (Sized where it is, its buttons stay.)
            guard let cover = buttonCovers[number], let from = boundsNow(number), abs(from.minX - frame.minX) > 0.5 || abs(from.minY - frame.minY) > 0.5 || cover.buttons?.contains(where: { $0.midX > 140 }) == true else { continue }
            places[number] = (places[number] ?? []).suffix(2) + [(frame, now() + 1)]
        }
        if any { stepHole() }
    }

    // In a drag of the sidebar's edge Margin's page says where the page area and a split's panes are before that's on the
    // screen. The holes at once there, a strip of the bare ground ran ahead of the sidebar (2026-12-23). So each hole reaches
    // as far as its pane did in the last frames too, over its window as far as that goes: under Margin's page.
    // (What's drawn in an app's colours goes further back, under that page as well, round a window that doesn't follow too: it's
    // there later than that on a busy Mac, and a moment after the edge is let go it's still on its way: `behind`.)
    typealias Places = [(at: Double, pane: CGRect)] // each from when on, the oldest first
    private var lately: [Int: Places] = [:]
    private var atRest: [Int: CGRect] = [:] // each window's pane before the drag: the first frame of one is late already
    private static let behind = 0.3
    private var letGo = -1.0
    // The places it had since `t`, the one it was in then among them.
    nonisolated static func since(_ t: Double, _ all: Places) -> Places { Array(all[(all.lastIndex { $0.at <= t } ?? 0)...]) }
    private func keepSides() {
        let t = now()
        let panes = window.pageRect.map { page in visibleHosts.isEmpty ? hosted.map { [($0, page)] } ?? [] : visibleHosts.map { ($0.window, $0.rect) } } ?? []
        guard pageDragged, !panes.isEmpty else {
            if !lately.isEmpty, letGo < 0 {
                letGo = t
                DispatchQueue.main.asyncAfter(deadline: .now() + Self.behind) { [weak self] in if let self, self.letGo >= 0 { self.updateHole() } }
            } else if t - letGo >= Self.behind - 0.01 { (lately, letGo) = ([:], -1) }
            if lately.isEmpty { atRest = Dictionary(panes, uniquingKeysWith: { a, _ in a }) }
            return
        }
        letGo = -1
        var changed = false
        for (number, pane) in panes {
            let its = Self.since(t - Self.behind, lately[number] ?? atRest[number].map { [(t - Self.behind, $0)] } ?? [])
            changed = changed || its.last?.pane != pane
            lately[number] = its.last?.pane == pane ? its : its + [(t, pane)]
        }
        if changed { DispatchQueue.main.asyncAfter(deadline: .now() + HostEngine.onScreen + 0.005) { [weak self] in if let self, self.followingPage { self.updateHole() } } }
    }
    // `r`: a hole, or a part of one, on the screen; `window`: whose.
    private func reached(_ r: CGRect, _ number: Int) -> CGRect {
        let its = followingPage ? Self.since(now() - HostEngine.onScreen, lately[number] ?? []) : []
        // (Never past where it goes in this step: it can be there before the next one is drawn.)
        guard its.count > 1, let now = boundsNow(number), case let on = goingTo[number].map(now.intersection) ?? now, case let all = on.isEmpty ? now : on else { return r }
        let left = min(r.minX, max(all.minX + 1, its.map(\.pane.minX).min() ?? r.minX)), right = max(r.maxX, min(all.maxX - 1, its.map(\.pane.maxX).max() ?? r.maxX))
        return CGRect(x: left, y: r.minY, width: right - left, height: r.height)
    }

    func followsPage(_ on: Bool) {
        guard core.setFollowing(on) else { return }
        if on {
            goingTo = [:] // (asked for in this drag only: moved since, out of sight, a window was cut to the place before)
            if !visibleHosts.isEmpty { readVisible() }
        } else {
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
        letIn = number
        guard core.setYielding(number) else { return }
        Diagnostics.note("Margin's window \(id): \(number.map { "another window (\($0)) in its Space: let in front of it" } ?? "no other window in its Space: in front again")")
        keepFront()
    }

    // Where popovers of the app shown reach past the page (HostEngine `letsThrough`): Margin's own is cut out there, the
    // pointer let through with it.
    private var beyond: [CGRect] = []
    func letThrough(_ windows: [CGRect]) {
        let its = windows.filter { $0.width > 0 && $0.height > 0 && $0.intersects(contentFrame) }
        guard its != beyond, !isClosed else { return }
        beyond = its
        slot?.beyond = its
        cutBeyond()
        pointerAgain()
        owner?.paneSceneChanged()
    }
    // (Under it the base in the colour round the page, as far as no app's window lies there: a popover shows through.)
    private let beyondGrounds = (0..<2).map { _ in CALayer() }
    private func cutBeyond() {
        guard let layer = panel.contentView?.layer, let base = window.contentView?.layer else { return }
        let all = contentFrame, page = window.pageRect ?? .zero
        func local(_ r: CGRect) -> CGRect { CGRect(x: r.minX - all.minX, y: all.maxY - r.maxY, width: r.width, height: r.height) }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        // (Beside the page: a popover is never far over it or under it, the display ends there.)
        for (g, side) in zip(beyondGrounds, [CGRect(x: all.minX, y: all.minY, width: page.minX - all.minX, height: all.height), CGRect(x: page.maxX, y: all.minY, width: all.maxX - page.maxX, height: all.height)]) {
            g.isHidden = beyond.isEmpty || side.width <= 0
            guard !g.isHidden else { continue }
            if g.superlayer !== base { base.addSublayer(g) }
            (g.frame, g.backgroundColor) = (local(side), ground.color?.cgColor)
        }
        guard !beyond.isEmpty else { return layer.mask = nil }
        let mask = CAShapeLayer(), path = CGMutablePath()
        path.addRect(CGRect(origin: .zero, size: all.size))
        // (Each one taken out: two over each other, a popover on a sheet, are both seen.)
        let holes = beyond.map(local).map { r in CGPath(roundedRect: r, cornerWidth: min(19, r.width / 2), cornerHeight: min(19, r.height / 2), transform: nil) }
        (mask.frame, mask.path) = (CGRect(origin: .zero, size: all.size), holes.reduce(path as CGPath) { $0.subtracting($1) })
        layer.mask = mask
    }

    // ---- in front of what it hosts ----

    // The one place Margin's window is put in front of what it hosts (FrontMechanism: MarginWindow.swift), called
    // whenever that could have changed: its full screen, what it hosts, an app activated, its window key or main, a
    // press (the `order` mechanism only), a yield over. In full screen and not yielding: raised a level (`level`), or
    // ordered right above the hosted window (`order`); a yield over, both: the raised level and ordered above the hosted
    // window again. Nothing at all while its window isn't on the current Space (the person is on another Space: a
    // change made then is one the window server may not show, and a read then says nothing). What the window server
    // holds is never read here, right after a change.
    func keepFront() {
        guard !isClosed, onCurrentSpace() else { return }
        if options.onDesktop { stand(); return }
        let k = core.keepFront(level: window.level.rawValue)
        if k.level != 0 { setLevel(k.level == 2 ? FrontMechanism.raised : .normal) }
        if k.has_above { orderAbove(Int(k.above)) }
        if k.has_below {
            window.order(.below, relativeTo: Int(k.below))
            panelOnTop()
        }
    }

    // ---- on the Desktop ----

    // From the front: Margin's panel, the apps shown, the base (the page's ground), then the apps held and not shown.
    // The panel a level up while Margin or an app it holds is in front, so an app coming forward is never over it. With
    // another app in front, or a second window of an app shown let in: at the ordinary level, right over the apps shown.
    // (Over that one too while something of Margin's is open over the page: the sidebar brought out where such a window lay came
    // out behind it, 2026-12-29.)
    private var letIn: Int?, openOver = false
    private var band: DesktopLook.Band?
    private var panelHeld: Bool { options.onDesktop || panel.parent === window }
    private(set) var stands = 0, corrected = 0
    // (Another Space shown: all of it stays as it was left, the strip over the menu bar with it, and slides back in so.
    // Told of the app in front there, Margin's panel went and came back only once its Space had arrived, and a bare dark
    // ground slid in; 2026-12-23.)
    // (Nor while Mission Control is open.)
    private var inView: Bool {
        if owner?.isHeld == true { owner?.misses(); return false }
        return !window.isVisible || isSeen
    }
    // The Desktop whose menu bar is to be out of sight by itself: this window goes up to the display's top there, with no band
    // over the bar (`DesktopLook.hides`). Whichever Desktop is shown: each has its own bar.
    var barSpace: UInt64? {
        guard options.onDesktop, !options.harness, !isClosed, isShown, isFullScreen, window.isVisible, let owner, !owner.hidden, !owner.asWindow, let screen = ownScreen, DesktopLook.hides(on: screen) > 0,
              owner.desktop?.hidesBar(over: ScreenGeometry.appKitRect(screen.frame)) == true else { return nil }
        return owner.own?.all[desk] ?? owner.spaceOf(window.windowNumber)
    }
    // (macOS doesn't take the bar away after all: a band over it, and this window below that.)
    func barRefused() { if options.onDesktop, !options.harness, isFullScreen, !isClosed { fillDisplay() } }
    func coverBar(slowly: Bool = false) {
        owner?.hidesBars(slowly: slowly)
        // (Its Space there again, and the look not told of it yet, 40 ms: the strip off for a frame or two at a swipe back, the
        // menu bar over the wallpaper, 2026-12-23. As it was left until then.)
        guard owner?.hidden != true, isShown, inView, owner?.desktop?.here != false else { return }
        let look = owner?.desktop, first = owner?.over(self) == nil, on = look?.covers == true && first
        band?.stay()
        own()
        // (In view because the pointer is at the top, not for another app's sake: on a plain ground, as in full screen.)
        if !on { band?.back(look?.lifted == true && first) { look?.stage.barTextIsWhite(over: window.windowNumber) } }
        band?.cover(on, slowly: slowly)
    }
    // macOS's own ⌘` turns from the window in front to the next one here and past Margin's to what lies behind it, ⇧⌘` from
    // the front to the very back, whatever Margin does with the key: a window that waits under the base came over the page
    // for a frame or two, another app's for good (2026-12-23). So windows with nothing in them stop it, two between the apps
    // shown and the base (with none shown the first is the front one, passed over), one behind everything: turned to, Margin
    // goes on to the app's own next one (`awaitTurn`).
    // (They can have the keys, else macOS makes Margin the front app and leaves them where they are. Not as Margin is made
    // the active app any other way: AppKit gave them to the one that had them last, and what was raised then went under it.)
    // (One set for all of Margin's windows, round the one in use (MarginWindows `stops`): with one each, macOS learnt of
    // them anew at every turn from one window to the other, passed them over at the next, and turned to one twice.)
    private var stops: [TurnStop] { owner?.stops ?? [] } // (the last one's behind everything)
    private var stopIsKey: Bool { stops.contains(where: \.isKeyWindow) }
    // (None while another app is in front: its ⌘` is its own.)
    private func stopTurns(_ list: [Int], away: Bool) {
        guard stops.count == 3 else { return }
        guard !away else { return stops.filter(\.isVisible).forEach { $0.orderOut(nil) } }
        let place = NSRect(x: window.frame.midX, y: window.frame.midY, width: 80, height: 50), front = stops.dropLast(), back = stops[2]
        for w in stops where w.frame != place { w.setFrame(place, display: true) }
        let base = list.firstIndex(of: window.windowNumber)
        if base.map({ $0 >= front.count && Array(list[($0 - front.count)..<$0]) == front.map(\.windowNumber) }) != true {
            owner?.placesStops()
            for w in front { w.order(.above, relativeTo: window.windowNumber) }
        }
        if let base, let at = list.firstIndex(of: back.windowNumber), base < at { return }
        back.orderBack(nil)
    }
    // macOS's window manager turns by an order of its own, made of what each app tells it as it orders its windows, as those
    // words come: "right under the app's window" said before that app's own word that it's in front put the base there, and
    // the stops with it, behind windows that wait, and ⌘` went to one of those (Safari's, 2026-12-23: after an app's start,
    // and at every second turn between two of Margin's windows). So it's told once more when all is in its place, a moment
    // after: on the screen nothing moves.
    private func tellOrder(after wait: TimeInterval) {
        let mine = settling
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in
            guard let self, mine == settling, !isClosed, stops.count == 3, coming == .no, owner?.hidden != true, owner?.desktop?.away == false, owner?.over(self) == nil, inView else { return }
            guard ProcessInfo.processInfo.systemUptime - pressedAt >= 0.12 else { return tellOrder(after: 0.15) } // (`stand`'s `under`: here it's said by the ones shown)
            let list = Self.serverOrder(), front = stops.dropLast().map(\.windowNumber), base = list.firstIndex(of: window.windowNumber) ?? 0
            guard base > front.count, Array(list[(base - front.count)..<base]) == front else { return }
            tellings += 1
            window.order(.below, relativeTo: list[base - front.count - 1])
            for w in stops.dropLast() { w.order(.above, relativeTo: window.windowNumber) }
            stops[2].orderBack(nil)
        }
    }
    private(set) var tellings = 0
    // An app just started is in: the window manager hears of its windows only a while after they're seen.
    func appOpened() { tellOrder(after: 0.4); tellOrder(after: 1.2) }
    private var opening = 0
    private func stopsOpen(_ open: Bool, after wait: TimeInterval = 0) {
        opening += 1
        guard wait > 0 else { return stops.forEach { $0.open = open } }
        let mine = opening
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in if let self, mine == opening { stopsOpen(open) } }
    }
    // (AppKit gives them to one as a menu of Margin's closes too, and to the same one each time Margin came in front after,
    // without asking `canBecomeKey`: taken for a turn, it put the page in front, and the menu just opened closed. They're
    // given up then, 2026-12-23.)
    // (And as a window of Margin's closes, ⌘ of its ⌘W still held: the one it was opened from, just in front, was left for
    // another at once, 2026-12-30.)
    private var turnPressed: Bool {
        turn != nil || Self.turnsByKey(command: CGEventSource.flagsState(.combinedSessionState).contains(.maskCommand), menu: owner?.menuOpenLately == true,
                                       asked: owner?.askedLately == true, closed: owner?.closedLately == true)
    }
    nonisolated static func turnsByKey(command: Bool, menu: Bool, asked: Bool, closed: Bool) -> Bool { command && !menu && !asked && !closed }
    func stopHasKeys() {
        if turn != nil { return awaitTurn() }
        guard NSApp.isActive else { return }
        guard turnPressed else {
            return DispatchQueue.main.async { [weak self] in
                self?.stops.filter(\.isKeyWindow).forEach { $0.resignKey() }
                self?.emptyKeys()
            }
        }
        // (Margin itself was in front: on to the app shown. With none, all as before the press: its field's keys back, or
        // nobody's, the stops in their places again.)
        DispatchQueue.main.async { [weak self] in
            guard let self, !isClosed, stopIsKey else { return }
            // (With nothing shown, given up before the next window comes: still the stop's then, macOS put Margin back in front
            // with it as the person next went to another app, 2026-12-28.)
            stopsLetGo()
            if owner?.turns(from: self) == true { return owner?.front?.stopsLetGo() ?? () }
            if hosted != nil, pageState == .shown { owner?.desktop?.turnOn(Self.serverOrder()) }
        }
    }
    // (Kept by a stop as the next Margin window came in front with nothing to show, its next ⌘` went from there: nowhere, then to
    // a window that waits behind it, 2026-12-25. One whose app is on its way gives them to that.)
    private func stopsLetGo() {
        guard stopIsKey, !waits, hosted == nil || pageState != .shown else { return }
        stopsOpen(false)
        if pageWantsKeyboard { panel.makeKey() }
        stops.filter(\.isKeyWindow).forEach { $0.orderOut(nil) }
        stopsOpen(true)
        settle()
        emptyKeys()
    }

    // On the way back from hiding: an app comes out of it under the windows of the one that was in front. The base stays over
    // those until it's raised, the plain page seen and never another app's window in it (five frames, 2026-12-23). For a
    // moment only: one that stays in front is seen. (Not on the way back from another app: what's shown is in view already.)
    private var backUntil = -1.0
    func comesBack() { backUntil = ProcessInfo.processInfo.systemUptime + 0.5 }
    private func others(over n: Int) -> Int? {
        guard ProcessInfo.processInfo.systemUptime < backUntil, let ours = owner?.desktop?.ours else { return nil }
        for w in CGWindowSource().onScreen() ?? [] {
            if w.number == n { return nil }
            if w.layer == 0, !ours(w.pid), w.alpha > 0, w.bounds.width >= 100, w.bounds.height >= 60 { return w.number }
        }
        return nil
    }
    private var refused = (window: 0, times: 0)
    private var pressedAt = -1.0 // a hosted window pressed: raised within the press tap's 120 ms at most
    // Where the base goes to be right behind `last`: under it, or over the one that's between; nil: it's there.
    nonisolated static func behind(_ list: [Int], base: Int, last: Int) -> (window: Int, over: Bool)? {
        guard let l = list.firstIndex(of: last), let b = list.firstIndex(of: base), b > l else { return (last, false) }
        return b == l + 1 ? nil : (list[l + 1], true)
    }
    // Says whether all of it was so already.
    // What Margin holds, where this window is. (Another one in view on another display has its own over there: this one's base over
    // those went over what it shows itself.)
    private func held() -> [Int] {
        guard let owner else { return [] }
        let all = owner.heldWindows()
        guard owner.several, NSScreen.screens.count > 1 else { return all }
        let mine = ScreenGeometry.appKitRect(window.frame)
        return all.filter { boundsNow($0)?.intersects(mine) != false }
    }
    @discardableResult private func stand() -> Bool {
        guard !options.harness, isShown || !enteringFirst, owner?.hidden != true else { return false }
        guard inView else { return true }
        stands += 1
        coverBar()
        if let used = owner?.over(self) { return stand(under: used.window.windowNumber) }
        let away = owner?.desktop?.away == true
        let all = Self.serverOrder(), empty = stops.map(\.windowNumber) + plates.values.map(\.windowNumber), list = all.filter { !empty.contains($0) }
        let at = Dictionary(list.enumerated().map { ($1, $0) }, uniquingKeysWith: { a, _ in a })
        let base = window.windowNumber
        let shown = (visibleHosts.count > 1 ? visibleHosts.map(\.window) : hosted.map { [$0] } ?? []).filter { at[$0] != nil }
        let front = shown.min { at[$0]! < at[$1]! }
        var back = shown.max { at[$0]! < at[$1]! }
        // (Its app's other windows behind it, in view beside a window smaller than the page: the base under them too.)
        if let seconds = owner?.secondWindows(), !seconds.isEmpty { while let b = back, at[b]! + 1 < list.count, seconds.contains(list[at[b]! + 1]) { back = list[at[b]! + 1] } }
        let up = !away && (letIn == nil || openOver)
        var right = true
        // (Behind all of it already, with another window between: over that one. "Under the last of them", said just as a press
        // brought that one in front, was over the other: a frame or two of plain page there, 2026-12-25.)
        func under(_ n: Int) {
            guard let to = Self.behind(list, base: base, last: n) else { return }
            window.order(to.over ? .above : .below, relativeTo: to.window)
            right = false
        }
        // (At another level it's behind all of that one: its place there right after, not a look later. The base was over it for a
        // frame each time another app's window came in front, 2026-12-23.)
        let moved = panel.level != (up ? FrontMechanism.raised : .normal)
        if moved { panel.level = up ? FrontMechanism.raised : .normal; right = false }
        if !panel.isVisible { panel.orderFront(nil); right = false }
        if case .over(let new) = coming {
            if let other = held().filter({ at[$0] != nil && !new.contains($0) }).min(by: { at[$0]! < at[$1]! }), at[base].map({ at[other]! < $0 }) ?? true { window.order(.above, relativeTo: other); right = false }
        } else if case .keep(let old) = coming, let last = old.filter({ at[$0] != nil }).max(by: { at[$0]! < at[$1]! }) {
            under(last)
        } else if let back, !away, let other = others(over: back) {
            if at[base].map({ $0 > at[other] ?? -1 }) ?? true { window.order(.above, relativeTo: other); right = false }
        } else if let back {
            under(back)
        } else if !away, !holeKept, let other = held().filter({ at[$0] != nil && !expected.contains($0) }).min(by: { at[$0]! < at[$1]! }), let b = at[base], at[other]! < b {
            // (Nothing shown: over what it holds. Never over those on their way in: with Stage Manager on the one before is hidden
            // first. And a split's come one by one, their loaders over them: the base went over the first before the second was
            // there, and they were asked for again, each by itself, 0.4 s later.)
            window.order(.above, relativeTo: other)
            right = false
        }
        if !up {
            if let letIn, !away, let l = at[letIn] {
                if let p = at[panel.windowNumber], p != l + 1 {
                    // (Asked under it a few times, and under the app's window as well each time: the two are one.)
                    refused = refused.window == letIn ? (letIn, refused.times + 1) : (letIn, 0)
                    if refused.times > 3, let front, at[front]! > l, at[front]! < p { owner?.standsWith(letIn); return false }
                }
                if moved || at[panel.windowNumber] != l + 1 { panel.order(.below, relativeTo: letIn); right = false }
            } else if var over = at[front ?? base] {
                // (Its app's own small windows over it, Safari's line with a link's address: under Margin's with it.)
                if let small = owner?.smallWindows() { while over > 0, small.contains(list[over - 1]) { over -= 1 } }
                if moved || at[panel.windowNumber] != over - 1 { panel.order(.above, relativeTo: list[over]); right = false }
            }
        }
        if !orderPlates(all) { right = false }
        stopTurns(right ? all : [], away: away)
        if !right { corrected += 1 }
        return right
    }

    // Another Margin window in use on this display: this one whole under its base.
    private func stand(under base: Int) -> Bool {
        placePlates()
        let all = Self.serverOrder(), low = panel.level == .normal
        if !low { panel.level = .normal }
        guard let at = all.firstIndex(of: base) else { return false }
        let mine = [panel.windowNumber, window.windowNumber].map { all.firstIndex(of: $0) ?? -1 }
        guard !low || !(at < mine[0] && mine[0] < mine[1]) else { return true }
        panel.order(.below, relativeTo: base)
        window.order(.below, relativeTo: panel.windowNumber)
        return false
    }
    // Behind a pane's window that lies over the rest of another's (`HostShownWindow.under`), the page's ground: an app that's
    // partly see-through showed the other app in it, its text and all (Warp beside HostsMachine, 2026-12-24). As large as what's
    // there of its window, right under it.
    private var plates: [Int: Plate] = [:]
    nonisolated static func platesUnder(_ all: [HostShownWindow]) -> Set<Int> {
        let low = all.filter { $0.under && $0.role != .card }
        // (A window lies from its pane's top left, and reaches past it to the right and down.)
        return Set(all.filter { h in h.role != .card && low.contains { $0.window != h.window && h.rect.maxX > $0.rect.minX + 1 && h.rect.maxY > $0.rect.minY + 1 } }.map(\.window))
    }
    private func placePlates() {
        let on = options.onDesktop && !options.harness && !isClosed && isShown && visibleHosts.count > 1 && owner?.over(self) == nil
        let its = on ? Self.platesUnder(visibleHosts) : []
        for (n, plate) in plates where !its.contains(n) { plate.close(); plates[n] = nil }
        for h in visibleHosts where its.contains(h.window) {
            // (No larger than its window is now: past that the other one is in view.)
            // (Followed: where it goes in this step. As far as it isn't there yet that's drawn over, and a step later the other
            // one was seen in it, 15 pt wide.)
            guard let now = followingPage ? goingTo[h.window] ?? boundsNow(h.window) : boundsNow(h.window)?.intersection(h.rect), !now.isEmpty else { continue }
            let plate = plates[h.window] ?? Plate(), frame = ScreenGeometry.appKitRect(now)
            if plate.appearance != window.appearance { plate.appearance = window.appearance }
            paints(plate)
            if plate.frame != frame { plate.setFrame(frame, display: true) }
            guard plates[h.window] == nil else { continue }
            plates[h.window] = plate
            own()
            if inView { orderPlates(Self.serverOrder()) }
        }
    }
    // (See-through while the base is: `clears`.)
    private func paints(_ plate: Plate) {
        if plate.isOpaque != window.isOpaque { plate.isOpaque = window.isOpaque }
        if plate.backgroundColor != window.backgroundColor { plate.backgroundColor = window.backgroundColor }
    }
    // The windows shown ordered among themselves: a window raised from under another came between that one and its plate, and
    // was seen through it, for good after a drag (2026-12-24).
    func repiled() { if !plates.isEmpty, inView, owner?.hidden != true { orderPlates(Self.serverOrder()) } }
    // Whether each was right under its window already.
    @discardableResult private func orderPlates(_ list: [Int]) -> Bool {
        var right = true
        for (n, plate) in plates {
            guard let i = list.firstIndex(of: n) else { continue }
            if i + 1 < list.count, list[i + 1] == plate.windowNumber { continue }
            plate.order(.below, relativeTo: n)
            right = false
        }
        return right
    }

    // In use again, or no more: the keys with the one a field of Margin's wants them in.
    func used(_ on: Bool) {
        if !on { letGoKeys() } else if pageWantsKeyboard { takeKeys() } else { returnKeys(looks: [0.15, 0.5]) }
        settle()
    }

    // An app on its way in front (HostEngine `Coming`).
    private var coming = HostEngine.Coming.no
    func coming(_ c: HostEngine.Coming) {
        guard c != coming, !isClosed else { return }
        coming = c
        stand()
        if c == .no, !followingPage { sayHostedFrames() }
    }

    // (On the Desktop the base is ordered in once, then only ever under the apps it's the ground of; the panel takes the keys.)
    func orderIn() {
        guard options.onDesktop else { return window.makeKeyAndOrderFront(nil) }
        if !window.isVisible { window.orderFront(nil) }
        settle()
    }
    // Margin made the active app by macOS's ⌘`: nothing of Margin's is raised but one of `stops`, which gets the keys a few ms
    // after (up to 50): waited for. ⌘ is still held then, as it isn't after a click on Margin's Dock icon or ⌘Tab. (On another
    // Desktop it's held for something else, a small window's ⌘O, a launcher's shortcut: Margin stayed there unseen, 2026-12-28.
    // Nor as its Desktop arrives after that, macOS making Margin active once more: taken for a turn, it had macOS bring Margin
    // back in front as the person next went to another app. Nor when Margin itself asked to be in front, `asked`: its Desktop
    // is in view as a small window's on another display.)
    private var turn: (from: [Int], since: Date)?
    struct Activations {
        static let arrives: TimeInterval = 1.5
        private var away = -Double.infinity // made active with another Desktop shown, ⌘ held
        mutating func isTurn(seen: Bool, command: Bool, asked: Bool, at now: TimeInterval) -> Bool {
            let arriving = now - away <= Self.arrives
            away = !seen && command ? now : -.infinity
            return seen && command && !asked && !arriving
        }
    }
    private var active = Activations()
    func turnBegins() {
        guard options.onDesktop, !isClosed, !NSApp.isActive, !options.harness, owner?.isAside(self) != true else { return }
        let asked = owner?.askedLately == true
        let turns = active.isTurn(seen: isSeen, command: CGEventSource.flagsState(.combinedSessionState).contains(.maskCommand), asked: asked, at: ProcessInfo.processInfo.systemUptime)
        guard asked || hosted != nil && pageState == .shown else { return }
        guard turns else { return stopsOpen(false) }
        turn = (Self.serverOrder(), Date())
        awaitTurn()
    }
    private func awaitTurn() {
        guard let t = turn, !isClosed else { return }
        let list = Self.serverOrder(), base = list.firstIndex(of: window.windowNumber) ?? .max
        let stop = stops.compactMap { list.firstIndex(of: $0.windowNumber) }.min() ?? .max
        let shown = list.firstIndex { n in hosted == n || visibleHosts.contains { $0.window == n } } ?? .max
        if stop < shown && shown < base || stopIsKey {
            turn = nil
            settle()
            if owner?.turns(from: self) == true { return owner?.front?.stopsLetGo() ?? () }
            owner?.desktop?.turnOn(t.from)
            returnKeys(looks: [0.15, 0.5])
        } else if base < shown || Date().timeIntervalSince(t.since) > 0.1 {
            turn = nil
            cameBack()
        } else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.004) { [weak self] in self?.awaitTurn() }
        }
    }
    // By its Dock icon or ⌘Tab: the page shown over what was in front, with its keys, in one step. (A field of Margin's
    // wants them: raised only.) `asked`: for sure, and not a link's doing.
    private func cameBack(asked: Bool = false) {
        guard owner?.over(self) == nil else { return settle() }
        // (A link clicked in another app can open where the person is.)
        if !asked, options.onDesktop, !options.harness, !isSeen || personBeside, let owner, owner.picked {
            return owner.unlessLink { [weak self] in if let self, !isClosed { cameBack(asked: true) } }
        }
        if pickedElsewhere() { return }
        settle()
        if returnsKeys { letGoKeys(); owner?.desktop?.comeBack() } else if hosted != nil { owner?.desktop?.raiseShown() }
        returnKeys(looks: [0.15, 0.5])
    }
    // The pointer is on another display than Margin's.
    private var personBeside: Bool { NSScreen.screens.count > 1 && window.screen.map { NSMouseInRect(NSEvent.mouseLocation, $0.frame, false) } == false }
    // Picked while another Desktop is shown: the app it shows is made the active one at once, and macOS goes to its windows as
    // it does for any app. Left to Margin the slide began a third of a second later, and with Margin the active app as its
    // Desktop arrived, macOS took its panel and the strip over the menu bar out and faded them in again (2026-12-23).
    private func pickedElsewhere() -> Bool {
        guard options.onDesktop, !options.harness, !isSeen, owner?.picked == true else { return false }
        owner?.comesUp(to: self)
        guard hosted != nil, pageState == .shown, !pageWantsKeyboard, NSApp.modalWindow == nil else { return false }
        letGoKeys()
        owner?.desktop?.comeBack()
        returnKeys(looks: [0.5])
        return true
    }
    // The panel and the strips over and behind the menu bar are above the ordinary level, and windows there float over the
    // Spaces to macOS: arriving at their Desktop with Margin the active app (its Dock icon), it took them out and faded them in
    // again. So the panel is always its Desktop's own, as an ordinary window is, and the strips are while another one is shown.
    // (Not always: Mission Control would have them as a window of their own.) As long as a small window for a link is open too:
    // its bar is a window of Margin's on the person's Desktop, and gone to that by a swipe macOS took all of these along, over
    // the windows there (2026-12-23).
    // (Not while the menu bar is in view, that small window open or its Desktop just arrived at: strips that are its own count
    // as windows reaching into the bar, and macOS lays its copy of the wallpaper over the black one, 2026-12-24.)
    // Always while another of Margin's windows has a Desktop too: gone to that by a swipe they'd come along the same way.
    private var floating = 0
    private var stays = false { didSet { own() } }
    var ownWindows: [NSWindow] { [window, panel] + (band?.both ?? []) + Array(plates.values) }
    func floats(shown: Bool, small: Bool) {
        guard options.onDesktop, !options.harness else { return }
        floating += 1
        let mine = floating
        for wait in [0, 0.3, 1.2] { DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in if let self, mine == floating { bringsHome(shown) } } }
        guard shown, !small, owner?.several != true else { return stays = true }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in if let self, mine == floating, !isClosed { stays = false } }
    }
    func own() {
        let its = stays && owner?.desktop?.lifted != true && owner?.isHeld != true
        for w in band?.both ?? [] where w.collectionBehavior.contains(.managed) != its { w.collectionBehavior.formSymmetricDifference(.managed) }
        // (The base and the plates, which Mission Control leaves out: they float over the Spaces too, 2026-12-25.)
        for w in [window] + Array(plates.values) where options.onDesktop && !options.harness && w.collectionBehavior.contains(.managed) != its {
            w.collectionBehavior = w.collectionBehavior.symmetricDifference([.managed, .transient])
        }
    }
    // (Taken along all the same, by whatever window of Margin's there: back. One made its Desktop's own over there came back to
    // that one from then on, and Margin's was without its sidebar.)
    private func bringsHome(_ shown: Bool) {
        guard !isClosed, owner?.hidden != true, window.isVisible, isSeen == shown else { return }
        let strays = ([window, panel] + (band?.both ?? [])).filter { $0.isVisible && sees($0) != shown }
        guard !strays.isEmpty else { return }
        Diagnostics.warn("Margin's window \(id): \(strays.count) of its windows \(shown ? "left on another Desktop" : "taken along to this one"): brought back")
        guard owner?.own?.takesBack() != true, shown else { return }
        for w in strays {
            w.collectionBehavior.insert(.moveToActiveSpace)
            if w === window { w.orderBack(nil) } else { w.orderFront(nil) }
            w.collectionBehavior.remove(.moveToActiveSpace)
        }
        settle()
    }
    private var settling = 0
    func settle() {
        settling += 1
        let mine = settling, from = Date()
        var firm = 0
        func look() {
            guard mine == settling, !isClosed, owner?.hidden != true, inView else { return }
            let right = stand(), away = owner?.desktop?.away == true
            // (Nothing of another app over the one shown either: its own raise is on its way until then.)
            // (One at its film, a full screen of its own, isn't there to be over.)
            let film = owner?.desktop?.atFilm() == true && visibleHosts.count < 2
            let apps = film ? [] : visibleHosts.count > 1 ? Set(visibleHosts.map(\.window)) : hosted.map { [$0] } ?? []
            firm = right && (away || film || letIn != nil || owner?.over(self) != nil || nothingOver(apps)) ? firm + 1 : 0
            guard firm < 3, Date().timeIntervalSince(from) < 0.6 else {
                if !away, !film { tellOrder(after: 0.08); tellOrder(after: 0.4) }
                if firm < 3 {
                    let l = Self.serverOrder(), i = l.firstIndex(of: window.windowNumber), h = hosted.flatMap { l.firstIndex(of: $0) }
                    Diagnostics.warn("Margin's window \(id): not settled: the base at \(i ?? -1), the app shown at \(h ?? -1), on this Space \(isSeen), active \(NSApp.isActive), away \(owner?.desktop?.away == true)")
                }
                return
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.008) { look() }
        }
        look()
    }

    // No window over the ones shown but their own apps' second ones.
    private func nothingOver(_ apps: Set<Int>) -> Bool {
        let seconds = (owner?.secondWindows() ?? []).union(plates.values.map(\.windowNumber))
        var left = apps
        for n in Self.ordinaryOrder() {
            if left.isEmpty { break }
            if left.remove(n) == nil, !seconds.contains(n) { return false }
        }
        return left.isEmpty
    }

    // Its display (OwnDisplay, below).
    private var ownDisplay = OwnDisplay()
    private var ownScreen: NSScreen? {
        let all = NSScreen.screens, on = window.screen.flatMap { s in all.firstIndex { $0 === s || $0.frame == s.frame } }
        return ownDisplay.pick(all.map(OwnDisplay.One.init(of:)), desktop: owner?.own?.display(of: desk).flatMap(OwnDisplay.uuid), lies: on).map { all[$0] } ?? window.screen ?? NSScreen.main
    }
    // Its place: the display's full-screen area, the band above it.
    private func fillDisplay() {
        guard let screen = ownScreen else { return }
        if owner?.asWindow == true { return standsAsWindow() }
        ownDisplay.takes(OwnDisplay.One(of: screen), of: NSScreen.screens.map(OwnDisplay.One.init(of:)))
        var frame = screen.frame
        frame.size.height -= DesktopLook.top(of: screen)
        if window.frame != frame { window.setFrame(frame, display: true) }
        let now = DesktopLook.band(over: screen, on: band)
        if now !== band {
            band?.close()
            band = now
            own()
            sayTopGround()
        }
        coverBar()
    }
    // Its page told how high the band is, for what its ground looks like there (ui/top-ground.ts); it says so as that changes.
    private func sayTopGround() {
        guard asked, options.onDesktop, !options.harness else { return }
        push(#"{"type":"topGround","above":\#(Double(band?.height ?? 0)),"below":\#(Double(band?.below ?? 0))}"#)
    }

    // ---- as an ordinary window (`MarginWindows.asWindow`) ----
    //
    // All that's seen is the panel: its corners round, its shadow round them, moved by its own top. The base, drawn clear, is right
    // under it wherever it goes.
    private static let corner: CGFloat = 16
    private var panelMoves: NSObjectProtocol?
    private func standsAsWindow() {
        if let band { band.close(); self.band = nil }
        if panelMoves == nil {
            (panel.movesItself, panel.hasShadow) = (true, true)
            panel.contentView?.layer?.cornerRadius = Self.corner
            panel.contentView?.layer?.cornerCurve = .continuous
            panel.contentView?.layer?.masksToBounds = true
            (window.isOpaque, window.backgroundColor) = (false, .clear)
            fillsPanel(panel.backgroundColor)
            panelMoves = NotificationCenter.default.addObserver(forName: NSWindow.didMoveNotification, object: panel, queue: nil) { [weak self] _ in
                MainActor.assumeIsolated { if let self, self.owner?.asWindow == true, self.window.frame != self.panel.frame { self.window.setFrame(self.panel.frame, display: false) } }
            }
            // (A second one beside the first, not right over it.)
            let n = CGFloat((owner?.controllers.firstIndex { $0 === self } ?? owner?.controllers.count ?? 0) % 6) * 28
            let middle = ScreenGeometry.appKitRect(Self.centred().offsetBy(dx: n, dy: n))
            if window.frame != middle { window.setFrame(middle, display: true) }
        } else if !NSScreen.screens.contains(where: { $0.visibleFrame.insetBy(dx: 40, dy: 40).intersects(window.frame) }) { // (its display gone)
            window.setFrame(ScreenGeometry.appKitRect(Self.centred()), display: true)
        }
        if panel.frame != interfaceFrame { panel.setFrame(interfaceFrame, display: true) }
    }
    // (Under round corners its ground is the content's, the panel itself clear.)
    private func fillsPanel(_ color: NSColor?) {
        let round = owner?.asWindow == true, its = round ? .clear : color ?? .clear
        if panel.backgroundColor != its { panel.backgroundColor = its }
        let under = round ? color?.cgColor : .clear
        if let layer = panel.contentView?.layer, layer.backgroundColor != under { layer.backgroundColor = under }
    }
    // Over the whole display from here on, as always.
    func fillsDisplay() {
        guard let panelMoves, !isClosed else { return }
        let color = panel.contentView?.layer?.backgroundColor.flatMap { NSColor(cgColor: $0) }
        NotificationCenter.default.removeObserver(panelMoves)
        self.panelMoves = nil
        (panel.movesItself, panel.hasShadow) = (false, false)
        panel.contentView?.layer?.cornerRadius = 0
        panel.contentView?.layer?.masksToBounds = false
        (window.isOpaque, window.backgroundColor) = (true, .windowBackgroundColor)
        fillsPanel(color)
        owner?.desktop?.enter()
        fillDisplay()
        attachPanel("over the display")
        updatePage()
        owner?.onEnteredFullScreen?(self)
    }

    // (Something moved or narrowed it: back.)
    private var filling = false
    private func heldInPlace() {
        guard options.onDesktop, owner?.asWindow != true, isFullScreen, !isClosed, !filling, let screen = ownScreen,
              window.frame.width != screen.frame.width || window.frame.minX != screen.frame.minX || window.frame.minY != screen.frame.minY
                || DesktopLook.hides(on: screen) > 0 && window.frame.maxY != screen.frame.maxY else { return }
        filling = true
        Diagnostics.warn("Margin's window \(id): moved to \(window.frame) by something else: back over the display")
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in
            guard let self else { return }
            self.filling = false
            self.fillDisplay()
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
        guard panel.parent === window, panel.isVisible || options.harness else { return }
        panel.order(.above, relativeTo: window.windowNumber)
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
    // at once: the card brightens and turns as its item comes back (2026-11-20: the launcher was drawn for the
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
        let covers = s.changed && pageState != .shown && keepsHole
        if covers { holeKept = true } else if pageState == .shown { holeKept = false }
        defer { if covers { letHoleGo() } }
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
            // (Its page left as it was, `leave`: told first whether anything's hosted now, and what else has changed since.)
            if asLeft {
                asLeft = false
                pushLayout(PageCore.pushMessage(.pageHosted, on: hosting))
                if visibleHosts.isEmpty, hostedFramesSent != nil { pushLayout(#"{"type":"hostedFrames","frames":[]}"#) }
                if !hosting { pushLayout(PageCore.pushMessage(.pageSlides, on: true)); pushLayout(#"{"type":"pageMin","width":null}"#) }
            }
            pushLayout(pageStateJSON)
        }
        keepFront()
        owner?.came(self)
    }

    // On the Desktop, the page area's hole and what's seen through it stay until its page has drawn over it (its loader,
    // its launcher): closed at once, the bare ground was seen for a frame or two in between (2026-12-23).
    private var holeKept = false, keeping = 0
    private var keepsHole: Bool { options.onDesktop && !options.harness && !isClosed && asked && ground.isShown && panelCanDraw(panel) }
    private func letHoleGo() {
        keeping += 1
        let mine = keeping, mark = layoutMark(), from = Date()
        func look() {
            guard mine == keeping, holeKept else { return }
            if let mark, !drawnThrough(mark), Date().timeIntervalSince(from) < 0.2, !isClosed {
                return DispatchQueue.main.asyncAfter(deadline: .now() + 0.004) { look() }
            }
            holeKept = false
            updateHole()
            // (And its base over what was shown, which was seen through the hole until now.)
            if options.onDesktop, hosted == nil { settle() }
        }
        look()
    }

    // (The core's: page/push.rs `state_message`, the same bytes as before.)
    var pageStateJSON: String { core.stateMessage }

    // Whether Safari's windows have no toolbar (MarginWindows `setSafariBare`), told to its page. Their title bar stays, above
    // the page: a stacked one's lies in the gap over it, under Margin's ground, so that is as tall.
    func sayBare() {
        let bare = owner?.safariBare == true
        push(#"{"type":"hostBand","height":"# + (bare ? "\(Int(HostEngine.titleBand))" : "0") + "}")
        push(#"{"type":"hostBare","on":false}"#)
    }
    // The browser's copy asked to show the item is slow, or no longer (the session's, docs/LINK-RESILIENCE.md §1 rule
    // 8): the loader at once, and its page told, which says "Safari is slow…" under it.
    func setCopySlow(_ on: Bool) {
        guard core.setCopySlow(on) else { return }
        settlePage()
        pushLayout(pageStateJSON)
    }

    // Margin's start held up (HostedSession `holdStartup`): what's wrong, on the start screen with its two choices.
    func setStartupStuck(_ why: String?) {
        guard core.setStuck(why) else { return }
        Diagnostics.note("Margin's window \(id): the start screen \(why == nil ? "no longer held up" : "held up: what's wrong said, Try again and Continue without Safari")")
        push(pageStateJSON)
    }
    // Margin's start (HostedSession `startup`): its loader says "Getting you started…", not "Opening …" (the page's words).
    private var starting: Bool { core.read.starting }

    // The hosted window's bounds read from the window server (kept: a layout report, a pointer move never reads them).
    private func readHosted() {
        core.setHostedFrame(hosted.flatMap { boundsNow($0) })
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
        let dark = isPrivate || NSApplication.shared.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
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
    // A page covered by its own plain colour while its window is made again (HostEngine `remade`), then faded out. (`part`:
    // from then on only so much of it at its top right.)
    private(set) var pageCover: NSView?
    func coverPage(_ number: Int, _ color: NSColor?, _ part: CGSize? = nil) {
        let last = pageCover
        if let color {
            guard let its = windowAppGrounds[number], let content = panel.contentView, !its.isHidden else { return }
            if part == nil { last?.removeFromSuperview() }
            let all = its.frame, size = CGSize(width: min(part?.width ?? all.width, all.width), height: min(part?.height ?? all.height, all.height))
            let view = NSView(frame: CGRect(x: all.maxX - size.width, y: all.maxY - size.height, width: size.width, height: size.height))
            view.wantsLayer = true
            view.layer?.backgroundColor = color.cgColor
            view.layer?.cornerRadius = its.layer?.cornerRadius ?? 0
            view.layer?.maskedCorners = its.layer?.maskedCorners ?? []
            content.addSubview(view, positioned: .above, relativeTo: windowAppGrounds.values.max { a, b in (content.subviews.firstIndex(of: a) ?? 0) < (content.subviews.firstIndex(of: b) ?? 0) })
            pageCover = view
            // (All of it within two frames: its window is there that long at least, HostEngine `remade`.)
            if part == nil, last == nil {
                view.alphaValue = 0
                NSAnimationContext.runAnimationGroup { $0.duration = 0.025; view.animator().alphaValue = 1 }
            }
        } else { pageCover = nil }
        if part != nil || color == nil, let view = last {
            NSAnimationContext.runAnimationGroup({ $0.duration = 0.1; view.animator().alphaValue = 0 }, completionHandler: { view.removeFromSuperview() })
        }
    }
    var windowAppGround: WindowGroundView? { hosted.flatMap { windowAppGrounds[$0] } }
    private var windowAppGroundMessage: String?

    // A window's own edge, a light line the window server draws round it, just inside its bounds (macOS 27): the surround is
    // drawn this far over it, so the app sits in the page with no border. Drawn only: the pointer's hole stays the window's.
    nonisolated static let windowRim: CGFloat = 3
    // `opening` less the rim along each edge that's the window's own (short of its card, or at the window's bounds): an
    // edge the page cuts the window at has none. A corner between two such edges follows the window's own (`corners`).
    // `drag`: the card is the window's share of the page then, up to the middle of the gap beside it: an edge is its own where
    // its bounds say so, or that far from the card's that it's surely late (3 pt of the app's colour stood along the divider as a drag began, the title bar's buttons
    // filled from it: dots, 2026-12-24). And from its `pane`'s, where that's given: under a pane's title bar the gap is wide.
    nonisolated static func rimless(_ opening: CGRect, radii: [CGFloat], card: CGRect, window: CGRect?, corners: [CGFloat]?, drag: Bool = false, pane: CGRect? = nil) -> WindowGroundView.Hole {
        let kept = WindowGroundView.Hole(rect: opening, radii: radii)
        // (Corners read as square: a full-screen window's, which has no rim.)
        guard min(opening.width, opening.height) > 8 * windowRim, corners?.allSatisfy({ $0 == 0 }) != true else { return kept }
        func own(_ edge: (CGRect) -> CGFloat) -> Bool {
            let far: CGFloat = drag && window != nil ? 8.5 : 0.5
            return abs(edge(opening) - edge(card)) > far && pane.map { abs(edge(opening) - edge($0)) > far } != false || window.map { abs(edge(opening) - edge($0)) <= 0.5 } == true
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

    // Where a page starts under its window's title bar, in the content's points, when that bar lies over `top`.
    private func titleShown(_ number: Int, _ top: CGFloat) -> CGFloat? {
        guard let title = owner?.titleInView?(number), let frame = boundsNow(number) ?? (number == hosted ? hostedFrame : nil) else { return nil }
        let y = frame.minY + title - contentFrame.minY
        return y > top + 0.25 ? y : nil
    }
    private func updateWindowAppGround() {
        guard owner?.windowedApp != nil, let content = panel.contentView, let page = window.pageRect, !page.isEmpty, let hole = ground.hole else {
            leave(Array(windowAppGrounds.values))
            windowAppGrounds.removeAll()
            windowAppCorners.removeAll()
            windowAppGroundMessage = nil
            return
        }
        let none = hosted == nil && visibleHosts.isEmpty // (its hole kept through a switch's grace all the same)
        if !none { coversLeft() }
        let origin = contentFrame.origin
        func local(_ rect: CGRect) -> CGRect { rect.offsetBy(dx: -origin.x, dy: -origin.y) }
        var cuts = [WindowGroundView.Hole(rect: hole, radii: ground.radii)] + ground.extras
        var keep = Set<Int>()
        // While a drag is followed each window comes after its pane: what it leaves open is drawn as round a small one, in its
        // app's own colour (a strip of Margin's ground stood there, up to 39 pt on a busy Mac, 2026-12-23).
        let follows = followingPage || !lately.isEmpty, shares = follows ? followShares(page) : [:]
        var filled = Set<Int>(), drawn: [Int: CGRect] = [:]
        // (The page area's own corners, each as the theme draws it: under Margin's toolbar the upper two are square. A pane's are alike.)
        func corners(_ card: CGRect) -> [CGFloat] {
            if let r = layout?.radii, r.count == 4, card == local(page) { return r.map { CGFloat($0) } }
            return Array(repeating: window.pageRadius, count: 4)
        }
        // A page's title bar over it, in the colour of the page's own top edge, live (its buttons and Safari's line under them
        // gone with it). `card`: where its window doesn't reach all of that yet, the rest in the page's own colour.
        func pageTop(_ number: Int, _ opening: CGRect, _ title: CGFloat, _ radii: [CGFloat], card: CGRect? = nil) {
            guard AppColorFill.available, title < opening.maxY - 60 else { return }
            let card = card ?? opening
            keep.insert(number)
            // (The one of the page before it, in the same place: its colours are there already.)
            let old = windowAppGrounds[number] == nil ? windowAppGrounds.keys.first { n in owner?.titleInView?(n) != nil && n != hosted && !visibleHosts.contains { $0.window == n } } : nil
            let view = windowAppGrounds[number] ?? old.flatMap { windowAppGrounds.removeValue(forKey: $0) } ?? WindowGroundView(frame: .zero)
            windowAppGrounds[number] = view
            view.layer?.masksToBounds = true
            if view.superview == nil { content.addSubview(view, positioned: .above, relativeTo: ground) }
            let rect = ScreenGeometry.appKitRect(card, mainHeight: contentFrame.height)
            if view.frame != rect { view.frame = rect }
            let radius = radii.max() ?? 0
            if view.layer?.cornerRadius != radius { view.layer?.cornerRadius = radius }
            let round: [CACornerMask] = [.layerMinXMaxYCorner, .layerMaxXMaxYCorner, .layerMaxXMinYCorner, .layerMinXMinYCorner]
            let mask = CACornerMask(round.enumerated().filter { $0.offset < radii.count && radii[$0.offset] > 0 }.map(\.element))
            if view.layer?.maskedCorners != mask { view.layer?.maskedCorners = mask }
            let under = CGRect(x: opening.minX - card.minX, y: title - card.minY, width: opening.width, height: opening.maxY - title)
            view.show(color: .windowBackgroundColor, hole: under, radii: [])
            view.tone(under, above: true)
            let hung = owner?.hungOver?()
            view.cut(hung.map { local($0.rect).offsetBy(dx: -card.minX, dy: -card.minY) }, radius: hung?.radius ?? 0)
        }
        func message(_ byApps: Bool) -> String {
            let parts = cuts.map { cut -> String in
                let r = cut.rect
                let box = [r.minX, r.minY, r.width, r.height]
                let radii = cut.radii.count == 4 ? cut.radii : [0, 0, 0, 0]
                return #"{"rect":\#(box),"radii":\#(radii)}"#
            }
            return #"{"type":"groundHoles","holes":[\#(parts.joined(separator: ","))]\#(byApps ? #","filled":true"# : "")}"#
        }
        // Round an app smaller than its part of the page (`card`), with a preview's card (`over`) lying over some of it.
        func surround(_ number: Int, _ card: CGRect, _ opening: CGRect, _ over: CGRect) {
            guard !card.isEmpty, card != opening, card.contains(opening) else { return }
            if windowAppCorners[number] == nil { windowAppCorners[number] = hostedCorners(number) }
            keep.insert(number)
            filled.insert(number)
            let view = appGround(number, in: content), rect = ScreenGeometry.appKitRect(card, mainHeight: contentFrame.height)
            if view.frame != rect { view.frame = rect }
            let hole = Self.rimless(opening, radii: [0, 0, 0, 0], card: card, window: boundsNow(number).map(local), corners: windowAppCorners[number])
            view.show(color: .windowBackgroundColor, hole: hole.rect.offsetBy(dx: -card.minX, dy: -card.minY), radii: hole.radii)
            let inner = over.offsetBy(dx: -card.minX, dy: -card.minY)
            view.tone(opening.offsetBy(dx: -card.minX, dy: -card.minY), but: inner)
            view.cut(inner)
            // (What's open for the window already, and the card, taken out: no two of them may overlap.)
            cuts += cuts.map(\.rect).reduce([card]) { left, r in left.flatMap { Self.subtract($0, r) } }.map { .init(rect: $0, radii: []) }
        }
        // A preview's card over the page: the page goes on behind it as it was, round a small app too (the card left out of
        // that; the plain ground was there till it closed, 2026-12-24).
        if cardHole != nil || visibleHosts.contains(where: { $0.role == .card }) {
            let behind = visibleHosts.isEmpty ? hosted.map { [($0, page)] } ?? [] : visibleHosts.filter { $0.role != .card }.map { ($0.window, $0.rect) }
            for (number, rect) in behind {
                guard let its = boundsNow(number)?.intersection(rect).intersection(page), !its.isEmpty, case let opening = local(its) else { continue }
                if let title = titleShown(number, opening.minY) {
                    pageTop(number, opening, title, opening == local(page) ? corners(opening) : pageCorners[number] ?? [0, 0, 0, 0])
                } else if let over = cardHole.map(local) { surround(number, local(rect.intersection(page)), opening, over) }
            }
            // The card's own title bar, where the theme has no bar over it: in the colour of its page's top edge, over what's
            // drawn of the page behind.
            for h in paneHoles where h.card {
                let opening = local(h.rect)
                guard let title = titleShown(h.window, opening.minY) else { continue }
                pageTop(h.window, opening, title, Array(repeating: cardRadius, count: 4))
                let drawn = Set(windowAppGrounds.values.map { ObjectIdentifier($0) })
                if let view = windowAppGrounds[h.window], let last = content.subviews.last(where: { drawn.contains(ObjectIdentifier($0)) }), last !== view {
                    content.addSubview(view, positioned: .above, relativeTo: last)
                }
            }
            for n in windowAppGrounds.keys where !keep.contains(n) { windowAppGrounds.removeValue(forKey: n)?.removeFromSuperview() }
            windowAppGroundMessage = nil
            if !filled.isEmpty { windowAppGroundMessage = message(false) }
            return
        }
        func surround(_ number: Int, _ area: CGRect, _ opening: CGRect) {
            let card = local(shares[number] ?? area.intersection(page))
            guard let index = cuts.firstIndex(where: { follows ? opening.contains(CGPoint(x: $0.rect.midX, y: $0.rect.midY)) : $0.rect == opening }) else { return }
            // (A window that's late lies past its card on one side and short of it on the other.)
            let opening = follows ? cuts[index].rect.intersection(card) : opening
            guard !card.isEmpty, !opening.isEmpty, card.contains(opening) else { return }
            if let title = titleShown(number, opening.minY) {
                // (Its window short of its card, as the sidebar is dragged or goes: a strip of Margin's ground stood there.)
                pageTop(number, opening, title, follows || card == opening ? cuts[index].radii : corners(card), card: card)
                pageCorners[number] = cuts[index].radii
                guard keep.contains(number) else { return }
                if follows { filled.insert(number); drawn[index] = card } else if card != opening { cuts[index] = .init(rect: card, radii: corners(card)) }
                return
            }
            guard follows || card != opening || owner?.windowedApp?(number) != nil else { return }
            if windowAppCorners[number] == nil { windowAppCorners[number] = hostedCorners(number) }
            // (Nothing to draw round one that fills its card, unless its corners say it's a window with a rim.)
            filled.insert(number)
            guard card != opening || windowAppCorners[number]?.contains(where: { $0 > 0 }) == true else { return }
            keep.insert(number)
            let view = appGround(number, in: content)
            view.cut(nil)
            let rect = ScreenGeometry.appKitRect(card, mainHeight: contentFrame.height)
            if view.frame != rect { view.frame = rect }
            // (A window that fills its card: the ground's own hole there, its corners kept; only the rim is drawn over.)
            let fills = follows || card == opening, radii = cuts[index].radii, own = fills ? radii : corners(card), radius = fills ? window.pageRadius : own.max() ?? 0
            if view.layer?.cornerRadius != radius { view.layer?.cornerRadius = radius }
            let round: [CACornerMask] = [.layerMinXMaxYCorner, .layerMaxXMaxYCorner, .layerMaxXMinYCorner, .layerMinXMinYCorner]
            let mask = CACornerMask(round.enumerated().filter { $0.offset < own.count && own[$0.offset] > 0 }.map(\.element))
            if view.layer?.maskedCorners != mask { view.layer?.maskedCorners = mask }
            let frame = (number == hosted && !follows ? hostedFrame : fills ? boundsNow(number) : nil).map(local)
            let hole = Self.rimless(opening, radii: radii, card: card, window: frame, corners: windowAppCorners[number], drag: follows, pane: follows ? local(area) : nil)
            view.show(color: .windowBackgroundColor,
                      hole: hole.rect.offsetBy(dx: -card.minX, dy: -card.minY), radii: hole.radii)
            // (The app's own colours, live. None where the window leaves nothing of its card: they were drawn all the same,
            // half of what the window server drew for a page at rest, 2026-12-23.)
            let whole = !follows && card == opening && hole.rect == opening
            view.tone(whole ? nil : opening.offsetBy(dx: -card.minX, dy: -card.minY), sizing: follows || owner?.windowSizesItself?(number) == true)
            drawn[index] = card
            if !fills { cuts[index] = .init(rect: card, radii: own) }
        }
        if visibleHosts.count > 1 {
            for h in paneHoles {
                if let v = visibleHosts.first(where: { $0.window == h.window }) { surround(h.window, v.rect, local(h.rect)) }
            }
        } else if let hosted {
            // (Beside a pane that didn't open, its own only.)
            let middle = CGPoint(x: hole.midX + origin.x, y: hole.midY + origin.y), area = paneLayout?.panes.first { $0.rect.contains(middle) }?.rect ?? page
            surround(hosted, core.backdropGround ? area : hole.offsetBy(dx: origin.x, dy: origin.y), hole)
            // (A page about to take an app's place: its title bar covered before it's seen.)
            if !expected.contains(hosted), !keep.contains(where: { owner?.titleInView?($0) != nil }) {
                for n in expected { if let title = titleShown(n, hole.minY) { pageTop(n, hole, title, ground.radii) } }
            }
        }
        windowAppCorners = windowAppCorners.filter { n, _ in n == hosted || visibleHosts.contains { $0.window == n } }
        pageCorners = pageCorners.filter { n, _ in n == hosted || visibleHosts.contains { $0.window == n } }
        for n in windowAppGrounds.keys where !keep.contains(n) {
            guard let view = windowAppGrounds.removeValue(forKey: n) else { continue }
            if none { leave([view]) } else { view.removeFromSuperview() }
        }
        // (All of them drawn round: the page opens its card and its panes as it lays them out, told so once.)
        let shown = visibleHosts.count > 1 ? visibleHosts.map(\.window) : hosted.map { [$0] } ?? []
        let byApps = follows && !shown.isEmpty && filled.isSuperset(of: shown)
        if !byApps { followMessage = nil }
        // (Not all of them: those drawn round are open as far as they're drawn all the same.)
        if follows, !byApps { for (i, card) in drawn { cuts[i] = .init(rect: card.intersection(local(page)), radii: corners(card)) } }
        guard byApps || !keep.isEmpty else { windowAppGroundMessage = nil; return }
        if let followMessage { windowAppGroundMessage = followMessage; return }
        windowAppGroundMessage = message(byApps)
        if byApps { followMessage = windowAppGroundMessage }
    }
    // What covered a window's title bar or its buttons as nothing is hosted any more: gone a moment later. The window is on
    // the screen a frame or two longer, and what the page draws in its place (Settings, its loader) comes above these as late:
    // its three buttons stood there till then (2026-12-27). And not while the window is still seen through the hole kept for
    // a page that takes longer (`letHoleGo`): on a busy Mac they came back for 0.05 s before Settings did (2026-12-29).
    private var leaving: [NSView] = []
    private func leave(_ covers: [NSView]) {
        guard !covers.isEmpty else { return }
        leaving += covers
        leave(covers, in: 0.1, looks: 10)
    }
    private func leave(_ covers: [NSView], in time: TimeInterval, looks: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + time) { [weak self] in
            if let self, self.holeKept, looks > 0, covers.contains(where: self.leaving.contains) { return self.leave(covers, in: 0.05, looks: looks - 1) }
            for view in covers { view.removeFromSuperview() }
            self?.leaving.removeAll { covers.contains($0) }
        }
    }
    private func coversLeft() {
        guard !leaving.isEmpty else { return }
        for view in leaving { view.removeFromSuperview() }
        leaving.removeAll()
    }
    private func appGround(_ number: Int, in content: NSView) -> WindowGroundView {
        let view = windowAppGrounds[number] ?? WindowGroundView(frame: .zero)
        if view.superview == nil {
            windowAppGrounds[number] = view
            view.layer?.masksToBounds = true
            content.addSubview(view, positioned: .above, relativeTo: ground)
        }
        return view
    }
    private var followMessage: String? // the one said as a drag began, till it's over
    private var pageCorners: [Int: [CGFloat]] = [:] // each page's hole's, by its window: kept for a preview over it

    // What each window shown is to fill of the page: that as far as it went in the last frames, shared out between them where
    // the page has its line between two of them now. (Between the windows as they stood, one that was late showed on the other
    // side of a divider dragged: a strip of the app beside it, up to 85 pt, 2026-12-24.)
    private func followShares(_ page: CGRect) -> [Int: CGRect] {
        let shown = visibleHosts.count > 1 ? visibleHosts.map(\.window) : hosted.map { [$0] } ?? []
        guard shown.allSatisfy({ boundsNow($0) != nil }) else { return [:] }
        let panes = shown.map { n in Self.since(now() - HostEngine.onScreen, lately[n] ?? []).first?.pane ?? visibleHosts.first { $0.window == n }?.rect ?? page }
        let area = lately.values.joined().reduce(page) { $0.union($1.pane) }
        return Dictionary(zip(shown, Self.shares(area, panes)), uniquingKeysWith: { a, _ in a })
    }
    // `area` shared out: to each window what's nearest to it, up to the middle between it and the one beside it.
    nonisolated static func shares(_ area: CGRect, _ windows: [CGRect]) -> [CGRect] {
        windows.indices.map { i in
            windows.indices.reduce(area) { its, j in
                guard j != i else { return its }
                let w = windows[i], o = windows[j], dx = o.midX - w.midX, dy = o.midY - w.midY
                var its = its
                if abs(dx) * (w.height + o.height) >= abs(dy) * (w.width + o.width) { // side by side
                    let at = ((dx > 0 ? w.maxX + o.minX : o.maxX + w.minX) / 2).rounded()
                    if dx > 0 { its.size.width = max(0, min(its.maxX, at) - its.minX) } else { let x = max(its.minX, at); its = CGRect(x: x, y: its.minY, width: max(0, its.maxX - x), height: its.height) }
                } else {
                    let at = ((dy > 0 ? w.maxY + o.minY : o.maxY + w.minY) / 2).rounded()
                    if dy > 0 { its.size.height = max(0, min(its.maxY, at) - its.minY) } else { let y = max(its.minY, at); its = CGRect(x: its.minX, y: y, width: its.width, height: max(0, its.maxY - y)) }
                }
                return its
            }
        }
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
        var views: [NSView] { [view, patch].compactMap { $0 } }
        func remove() { for v in views { v.removeFromSuperview() } }
        var buttons: [CGRect]? // in the window, from its top left
        var size = CGSize.zero // ...as wide as it was then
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
    // The windows about to come in front in the page area, and each one's buttons as last read: covered before they're
    // seen (the app in front first and its cover after showed them for a frame or two, 2026-12-22).
    private var expected: [Int] = []
    private var knownButtons: [Int: (pid: pid_t, buttons: [CGRect], size: CGSize)] = [:]
    func knowButtons(_ number: Int, pid: pid_t, _ listed: [CGRect], size: CGSize) {
        let own = Self.titleButtons(listed, width: size.width)
        if Self.titleButtonArea(own) != nil { knownButtons[number] = (pid, own, size) }
    }
    private var expecting = 0
    func expect(_ numbers: [Int]) {
        guard !isClosed else { return }
        expecting += 1
        let mine = expecting
        // (One that never came: its cover isn't left on what's shown.)
        if !numbers.isEmpty {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
                guard let self, mine == expecting, !isClosed else { return }
                let here = expected.filter { n in n == self.hosted || self.visibleHosts.contains { $0.window == n } }
                if here != expected { expected = here; updateHole() }
            }
        }
        guard numbers != expected else { return }
        expected = numbers
        updateHole()
    }
    private var buttonHits: [CGRect] = []

    // ---- a window on the move ----

    // Where a shown window's app was asked to put it and it isn't yet, each until when: its buttons are painted out there as
    // well as where it is. An app moves its window as soon as it's asked, and Margin hears of it after: with the cover
    // following, the buttons were bare in 47 of 75 frames of a drag of the sidebar (2026-12-23). So both places are
    // covered, on the screen, before it's asked (HostEngine `put`).
    private var places: [Int: [(at: CGRect, until: Double)]] = [:]
    private static func near(_ a: CGRect, _ b: CGRect) -> Bool { abs(a.minX - b.minX) < 0.5 && abs(a.minY - b.minY) < 0.5 && abs(a.width - b.width) < 0.5 }
    // (Past the one it's at now, the places before it are over.)
    private func placesAhead(_ number: Int, at now: CGRect) -> [CGRect] {
        let t = self.now(), before = left(number, at: now, t)
        guard var list = places[number] else { return before }
        list = list.filter { $0.until > t }
        if let there = list.lastIndex(where: { Self.near($0.at, now) }) { list.removeFirst(there + 1) }
        places[number] = list.isEmpty ? nil : list
        return list.map(\.at) + before
    }
    // The places it left in the last two frames: the window server has it where it goes before that's on the screen (in a fast
    // drag one frame of 95 had its buttons bare, 2026-12-23).
    private var seenAt: [Int: CGRect] = [:]
    private var leftAt: [Int: [(at: CGRect, until: Double)]] = [:]
    private func left(_ number: Int, at now: CGRect, _ t: Double) -> [CGRect] {
        if let was = seenAt.updateValue(now, forKey: number), !Self.near(was, now) {
            leftAt[number, default: []].append((was, t + 0.034))
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.036) { [weak self] in if let self, !isClosed { coversAgain() } }
        }
        guard let list = leftAt[number]?.filter({ $0.until > t && !Self.near($0.at, now) }), !list.isEmpty else { leftAt[number] = nil; return [] }
        leftAt[number] = list
        return list.map(\.at)
    }
    private var goingTo: [Int: CGRect] = [:] // where each window shown was asked to be last
    func windowGoes(_ number: Int, to frame: CGRect) {
        if goingTo.count > 12 { goingTo = [:] }
        goingTo[number] = frame
        guard !isClosed, buttonCovers[number] != nil, let from = boundsNow(number), places[number] != nil || !Self.near(from, frame) else { return }
        places[number, default: []].append((frame, now() + 1))
        coversAgain()
        CATransaction.flush()
    }
    // It's there, or as far as it goes: the place it left isn't covered any longer. (Its app says so a moment before the
    // window server has it: looked at until then, for three frames.)
    func windowWent(_ number: Int, looks: Int = 12) {
        guard !isClosed, let last = places[number]?.last?.until else { return }
        if followingPage { return holeSoon() }
        coversAgain()
        CATransaction.flush()
        // (One asked since then has its own look.)
        guard places[number]?.last?.until == last else { return }
        guard looks > 0 else { places[number] = nil; return coversAgain() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.004) { [weak self] in
            if let self, self.places[number]?.last?.until == last { self.windowWent(number, looks: looks - 1) }
        }
    }
    private func coversAgain() {
        guard !holeKept else { return }
        if followingPage, !holeNow { return holeSoon() }
        if updateButtonCovers() {
            core.setHits(hits + buttonHits, captureAll: captureAll)
            if placeHole() { pointerAgain() }
        }
        fillCorners()
    }

    // Its title controls among what Accessibility lists (its zoom and its full-screen button are one), and what they take.
    // (At its left end, or at its right one where the system's language is written from the right.)
    static func titleButtons(_ listed: [CGRect], width: CGFloat? = nil) -> [CGRect] {
        listed.reduce(into: []) { out, b in
            guard (5...40).contains(b.width), (5...40).contains(b.height), (0...130).contains(b.minX) || width.map({ (0...130).contains($0 - b.maxX) }) == true,
                  (0...80).contains(b.minY), !out.contains(b) else { return }
            out.append(b)
        }
    }
    static func titleButtonArea(_ buttons: [CGRect]) -> CGRect? {
        let area = buttons.reduce(CGRect.null) { $0.union($1) }
        guard !area.isNull, area.height <= 60 else { return nil }
        return area.insetBy(dx: -4, dy: -3)
    }

    // Use the existing host poll for late or replaced title controls. Movement uses
    // cached relative coordinates immediately and never waits for Accessibility.
    // `anew`: something was just done in it (a press, another window of it the main one): read now, not when it's due.
    func refreshWindowControls(anew number: Int? = nil) {
        if let number { buttonCovers[number]?.nextRead = 0 }
        guard !buttonCovers.isEmpty, !isClosed, !followingPage,
              onCurrentSpace(), options.harness || (panel.isVisible && panel.alphaValue > 0 && visible()) else { return }
        for (number, cover) in buttonCovers where !cover.measuring && now() >= cover.nextRead {
            guard let size = cover.measuredSize, owner?.buttonsOf?(number) == cover.pid else { continue }
            measureControls(cover, number, size: size)
        }
    }

    private func readAgain(_ cover: ButtonCover, in wait: Double) {
        cover.nextRead = now() + wait
        DispatchQueue.main.asyncAfter(deadline: .now() + wait + 0.005) { [weak self] in self?.refreshWindowControls() }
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
            guard self.owner?.buttonsOf?(number) == pid else { return }
            // (An app too busy to answer, scrolling or loading, still has its buttons: the cover stays as it is, asked again.
            // Two such reads in a row took it away, 2026-12-22.)
            guard let listed else {
                cover.unanswered = min(cover.unanswered + 1, 5)
                self.readAgain(cover, in: 0.15 * pow(2, Double(cover.unanswered - 1))) // 0.15 s … 2.4 s
                return
            }
            cover.unanswered = 0
            let own = Self.titleButtons(listed, width: size.width), buttons = Self.titleButtonArea(own) == nil ? nil : own
            cover.misses = buttons == nil ? cover.misses + 1 : 0
            cover.same = cover.buttons == buttons ? cover.same + 1 : 0
            if (1...2).contains(cover.misses) { self.readAgain(cover, in: 0.15) } else { cover.nextRead = self.now() + (cover.same < 4 ? 1.5 : 6) }
            // One dropped AX reply should not blink a known good cover off.
            guard cover.misses != 1 else { return }
            let was = (cover.buttons, cover.size)
            (cover.buttons, cover.size) = (buttons, size)
            guard was != (buttons, size) else { return }
            self.knownButtons[number] = buttons.map { (pid, $0, size) }
            self.updateHole()
        }
    }

    // The corners where an app's window is rounder than its page, filled (`appCorners`): once the page's holes are where those
    // windows are. `cornered`: each window, its bounds, and its hole in the content's points.
    private var cornered: [(number: Int, frame: CGRect, opening: CGRect)] = []
    // (None under a preview's card: its page is seen there, and its own lower ones filled from what's beside it.)
    private func fillCorners() {
        let card = cardHole?.offsetBy(dx: -contentFrame.minX, dy: -contentFrame.minY)
        appCorners.show((cornered.flatMap { cornersToFill($0.number, $0.frame, $0.opening) } + pageCornersToFill()).filter { card?.contains($0.at) != true })
        cardCorners.show(card, radius: cardRadius)
    }
    // A page in a frame of its browser's (Edge's, its toolbar there for a moment; Chrome's, with a side panel): the frame is out of
    // sight, HostEngine `aim`, but the page in it has round corners, dark behind them (at the right the side panel, if it's there).
    private func pageCornersToFill() -> [AppColorCorner] {
        guard let framed = owner?.pageFramed else { return [] }
        return windowAppGrounds.flatMap { number, ground -> [AppColorCorner] in
            guard let frame = framed(number), let hole = ground.hole, let window = boundsNow(number) ?? (number == hosted ? hostedFrame : nil) else { return [] }
            let seen = hole.offsetBy(dx: ground.frame.minX, dy: contentFrame.height - ground.frame.maxY), all = window.offsetBy(dx: -contentFrame.minX, dy: -contentFrame.minY)
            // (The bar above it ends a point under its top, HostEngine `title`.)
            let page = CGRect(x: all.minX + frame, y: seen.minY - 1, width: all.width - 2 * frame, height: all.maxY - frame - seen.minY + 1)
            let round = pageCorners[number] ?? [], own = [0, 0] + (2..<4).map { $0 < round.count ? round[$0] : 0 }
            return AppColorCorner.around(seen, page: own, window: page, radii: Array(repeating: AppColorCorner.usual, count: 4))
        }
    }
    // (Never a page's of Safari: HostEngine `side` and `low` keep its corners out of sight.)
    private func cornersToFill(_ number: Int, _ frame: CGRect, _ opening: CGRect) -> [AppColorCorner] {
        guard owner?.windowedApp?(number) != nil else { return [] }
        let middle = CGPoint(x: opening.midX, y: opening.midY)
        var seen = ([WindowGroundView.Hole(rect: ground.hole ?? .null, radii: ground.radii)] + ground.extras).first { $0.rect.contains(middle) } ?? .init(rect: opening, radii: [])
        // (The page round a window smaller than it goes on over that window's own edges.)
        if let around = windowAppGrounds[number], let hole = around.hole {
            seen = .init(rect: hole.offsetBy(dx: around.frame.minX, dy: contentFrame.height - around.frame.maxY), radii: around.radii)
        }
        return AppColorCorner.around(seen.rect, page: seen.radii, window: frame.offsetBy(dx: -contentFrame.minX, dy: -contentFrame.minY),
                                     radii: AppColorCorner.radii(read: windowAppCorners[number] ?? hostedCorners(number), titled: buttonCovers[number]?.buttons != nil))
    }

    private func updateButtonCovers() -> Bool {
        guard let content = panel.contentView, owner?.buttonsOf != nil || !buttonCovers.isEmpty else { return false }
        var panes: [(Int, CGRect)] = []
        if visibleHosts.count > 1 {
            panes = paneHoles.map { ($0.window, $0.rect) }
        } else if let hosted, let hole {
            panes = [(hosted, hole)]
        }
        // One app taking another's place: both apps' buttons, those near each other in one cover, none filled from where
        // the other's are.
        let taking = expected.contains { number in !panes.contains { $0.0 == number } }
        if let clip = visibleHosts.count > 1 ? (panes.isEmpty ? nil : window.pageRect) : hole { for number in expected where !panes.contains(where: { $0.0 == number }) { panes.append((number, clip)) } }
        var painted: [(cover: ButtonCover, buttons: [CGRect], within: CGRect, from: CGRect, moving: AppColorPatch.Moving)] = []
        var shown = Set<Int>()
        var next: [CGRect] = []
        cornered = []
        let card = cardHole
        func inContent(_ r: CGRect) -> CGRect { CGRect(x: r.minX - contentFrame.minX, y: contentFrame.height - (r.maxY - contentFrame.minY), width: r.width, height: r.height) }
        for (number, part) in panes {
            // (Covered wherever in the page area it's seen, not in its own pane alone: as a split's panes are placed again, one
            // window can stand in the other's for some frames. What they're filled from is in its own.)
            let own = reached(part, number), clip = cardHole == nil ? own.union(window.pageRect ?? own) : own
            // (A page's title bar in view takes no press: it would move the window, or close it.)
            let at = own.offsetBy(dx: -contentFrame.minX, dy: -contentFrame.minY)
            if let title = titleShown(number, at.minY) { next.append(CGRect(x: at.minX, y: at.minY, width: at.width, height: min(title, at.maxY) - at.minY)) }
            // (Its bounds as they are now, never as last told: they were the ones from before all through a drag.)
            guard let pid = owner?.buttonsOf?(number), let frame = boundsNow(number) ?? (number == hosted ? hostedFrame : nil) else { continue }
            shown.insert(number)
            if buttonCovers[number]?.pid != pid {
                buttonCovers[number]?.remove()
                buttonCovers[number] = ButtonCover(pid)
                // (Read again all the same: an app can have put its toolbar in since, out of sight.)
                if let known = knownButtons[number], known.pid == pid { buttonCovers[number]?.buttons = known.buttons; buttonCovers[number]?.size = known.size }
            }
            guard let cover = buttonCovers[number] else { continue }
            cornered.append((number, frame, at))
            if cover.measuredSize != frame.size && !followingPage {
                measureControls(cover, number, size: frame.size)
            }
            guard let buttons = cover.buttons, let area = Self.titleButtonArea(buttons) else { cover.remove(); continue }
            // (At the right end of its title bar they go with its right side.)
            let right = area.midX > cover.size.width / 2
            func placed(_ f: CGRect) -> CGPoint { CGPoint(x: right ? f.maxX - cover.size.width : f.minX, y: f.minY) }
            // (Every place it may be seen at in the next frame: `places`.)
            let ats = placesAhead(number, at: frame).map(placed).reduce(into: [placed(frame)]) { list, p in
                if !list.contains(where: { abs($0.x - p.x) < 0.25 && abs($0.y - p.y) < 0.25 }) { list.append(p) }
            }
            // (At the right end of a window wider than its pane they'd be over the one beside it, for good.)
            let inView = right ? own : clip
            let areas = ats.map { area.offsetBy(dx: $0.x, dy: $0.y).intersection(inView) }.filter { !$0.isEmpty }
            let view = cover.view
            // (A preview's card lies over the panes, its page too: nothing of theirs is painted there. Smudges stood on it, 2026-12-24.)
            guard !areas.isEmpty, !areas.allSatisfy({ card?.contains($0) == true }) else { cover.remove(); continue }
            if view.superview == nil {
                content.addSubview(view, positioned: .below, relativeTo: webView)
            }
            let over = inContent(areas.reduce(CGRect.null) { $0.union($1) })
            if view.frame != over { view.frame = over }
            // (What they're filled from may lie under Margin's own: it's still that window's.)
            if CGRect(origin: .zero, size: cover.size).contains(area.insetBy(dx: 4 - AppColorPatch.grow - AppColorPatch.gap, dy: 3 - AppColorPatch.grow - AppColorPatch.gap)), cover.patch != nil {
                painted.append((cover, ats.flatMap { at in buttons.map { inContent($0.offsetBy(dx: at.x, dy: at.y)) } }, inContent(inView), inContent(own),
                                ats.count < 2 ? .no : ats.contains { abs($0.y - ats[0].y) > 0.5 } ? .upOrDown : .across))
                view.isHidden = true
            } else {
                cover.patch?.removeFromSuperview()
                view.isHidden = false
            }
            next += areas.map { $0.offsetBy(dx: -contentFrame.minX, dy: -contentFrame.minY) }
        }
        if taking, painted.count > 1 {
            var groups: [[(cover: ButtonCover, buttons: [CGRect], within: CGRect, from: CGRect, moving: AppColorPatch.Moving)]] = []
            func area(_ buttons: [CGRect]) -> CGRect { buttons.reduce(.null) { $0.union($1) } }
            for p in painted {
                if let i = groups.firstIndex(where: { $0.contains { area($0.buttons).insetBy(dx: -30, dy: -30).intersects(area(p.buttons)) } }) { groups[i].append(p) } else { groups.append([p]) }
            }
            painted = groups.map { group in
                for p in group.dropLast() { p.cover.patch?.removeFromSuperview() }
                return (group[group.count - 1].cover, group.flatMap(\.buttons), group.reduce(CGRect.null) { $0.union($1.within) }, group.reduce(CGRect.null) { $0.union($1.from) }, group.contains { $0.moving != .no } ? .across : .no)
            }
        }
        for p in painted {
            guard let patch = p.cover.patch else { continue }
            if patch.superview == nil { content.addSubview(patch, positioned: .above, relativeTo: p.cover.view) }
            patch.cover(p.buttons, within: p.within, from: p.from, but: card.map(inContent), moving: p.moving)
        }
        for number in buttonCovers.keys where !shown.contains(number) {
            guard let cover = buttonCovers.removeValue(forKey: number) else { continue }
            if panes.isEmpty { leave(cover.views) } else { cover.remove() }
            (seenAt[number], leftAt[number]) = (nil, nil)
        }
        // (While a drag has the pointer they're told once it's over.)
        guard next != buttonHits, !followingPage else { return false }
        buttonHits = next
        return true
    }

    private func updateHole() {
        if followingPage, !holeNow { return holeSoon() }
        var changed = placeHole()
        if !holeKept {
            if updateButtonCovers() {
                // Publish through the same hit geometry as menus, including the first press in another pane.
                core.setHits(hits + buttonHits, captureAll: captureAll)
                changed = placeHole() || changed
            }
            fillCorners()
        }
        if changed { pointerAgain() }
        fillPanes()
        sayGroundHoles()
        sayPanesCover()
        owner?.paneSceneChanged()
    }
    // The panes whose app's window can't be seen in them (PaneFill): every one while Mission Control is open, else those said
    // (`emptied`: HostEngine `fills`). At once where one goes; as Mission Control opens and closes they fade.
    private var emptied: Set<Int> = []
    func empty(_ windows: Set<Int>) {
        guard windows != emptied else { return }
        emptied = windows
        fillPanes()
    }
    // Those in a full screen of their own, Margin's Desktop shown meanwhile (HostEngine `fulls`): their places say so. (A press
    // there goes to it: nothing of this view takes one.)
    private var inFull: Set<Int> = []
    func full(_ windows: Set<Int>) {
        guard windows != inFull else { return }
        inFull = windows
        fillPanes(fade: windows.isEmpty ? 0 : 0.2)
    }
    func fillPanes(fade: Double = 0) {
        let all = owner?.overview == true || owner?.isLanding == true
        guard all || !emptied.isEmpty || !inFull.isEmpty || !paneFill.panes.isEmpty, options.onDesktop else { return }
        var its: [PaneFill.Pane] = []
        if ground.isShown, let first = ground.hole {
            for h in [WindowGroundView.Hole(rect: first, radii: ground.radii)] + ground.extras {
                let middle = CGPoint(x: h.rect.midX + contentFrame.minX, y: h.rect.midY + contentFrame.minY)
                guard let number = visibleHosts.count > 1 ? paneHoles.first(where: { $0.rect.contains(middle) })?.window : hosted, all || emptied.contains(number) || inFull.contains(number) else { continue }
                its.append(.init(window: number, rect: h.rect, radii: h.radii, words: inFull.contains(number) ? "In full screen. Click to show it." : nil) { [weak self] in self?.hostedPid(number).flatMap { NSRunningApplication(processIdentifier: $0)?.icon } })
            }
        }
        // (The base's colour, in the base's light or dark.)
        var color = NSColor.windowBackgroundColor.cgColor, ink = NSColor.secondaryLabelColor.cgColor
        window.effectiveAppearance.performAsCurrentDrawingAppearance { (color, ink) = (NSColor.windowBackgroundColor.cgColor, NSColor.secondaryLabelColor.cgColor) }
        paneFill.show(its, color: color, ink: ink, fade: fade)
    }
    // Its Desktop swiped to, and Mission Control opened before that was over: macOS makes Margin the active app in the middle of it,
    // AppKit orders the base in again, and it came over the wallpaper and all the windows in there for half a second, till they jumped
    // to their places (2026-12-25). So it's seen through until that's closed and all are back in their places. App Exposé had it and the plates as dark blocks behind the app's windows.
    fileprivate func clears(_ on: Bool) {
        guard options.onDesktop, owner?.asWindow != true, !isClosed, window.isOpaque == on else { return }
        window.isOpaque = !on
        window.backgroundColor = on ? .clear : .windowBackgroundColor
        Diagnostics.note("Margin's window \(id): its base \(on ? "see-through" : "solid again")")
        plates.values.forEach(paints) // (they came with it, dark and as large as their panes)
    }
    // Where each window shown was in the last two frames: the window server says where one goes before that's on the screen, and
    // two windows of one app (two pages of Safari) don't come there in the same frame.
    private var seenIn: [Int: [(at: Double, frame: CGRect)]] = [:]
    private func lastSeen() -> [Int: [CGRect]] {
        let t = now()
        var its: [Int: [(at: Double, frame: CGRect)]] = [:]
        for h in visibleHosts {
            guard let b = boundsNow(h.window) else { continue }
            var list = seenIn[h.window] ?? []
            if list.last?.frame != b { list.append((t, b)) }
            // (The one it had then among them.)
            its[h.window] = Array(list[(list.lastIndex { $0.at <= t - 0.034 } ?? 0)...])
        }
        seenIn = its
        if its.values.contains(where: { $0.count > 1 }) { DispatchQueue.main.asyncAfter(deadline: .now() + 0.036) { [weak self] in if let self, followingPage { holeSoon() } } }
        // (And where it goes in this step.)
        return Dictionary(uniqueKeysWithValues: its.map { n, list in (n, list.map(\.frame) + (goingTo[n].map { [$0] } ?? [])) })
    }
    // A pane's hole as far as the windows that lie over its window, right of it or below it, had left it: a strip of the page
    // beside it was seen at the divider, 30 pt wide, in 3 of 48 frames (2026-12-24). The app's own colour is there till then.
    nonisolated static func short(_ hole: CGRect, pane: CGRect, of others: [(pane: CGRect, at: CGRect)]) -> CGRect {
        others.reduce(hole) { r, o in
            guard r.intersects(o.at) else { return r }
            var its = r
            if o.pane.minX >= pane.maxX - 1 { its.size.width = o.at.minX - r.minX } else if o.pane.minY >= pane.maxY - 1 { its.size.height = o.at.minY - r.minY }
            return its.width > r.width / 2 && its.height > r.height / 2 ? its : r
        }
    }
    // Holes of a drag, one window later than the other: each up to its own share of the page, whole. (In pieces, one of them was
    // taken for the app's whole window and the rest drawn over: its pane dark for a frame or two, beside two panes one above the
    // other, 2026-12-24.) Overlapping still: where both are, there's one.
    nonisolated static func apart(_ holes: [WindowGroundView.Hole], _ shares: [CGRect?]) -> [WindowGroundView.Hole] {
        let its = zip(holes, shares).map { hole, share -> WindowGroundView.Hole in
            guard let own = share.map(hole.rect.intersection), !own.isEmpty else { return hole }
            return .init(rect: own, radii: hole.radii)
        }
        return overlap(its) ? groundHoles(its.map { ($0.rect, $0.radii) }) : its
    }
    private nonisolated static func overlap(_ holes: [WindowGroundView.Hole]) -> Bool { holes.indices.contains { i in holes[..<i].contains { $0.rect.intersects(holes[i].rect) } } }
    private func placeHole() -> Bool {
        // (A follow: the hosted window's bounds read again at each placing, the hole where it is, a frame or more behind
        // the page's card as it takes each rect; the ground in the gap, never the backdrop. The model's bounds: no wait
        // for this process's transaction, issue #14.)
        // Splits read a batch at the beginning, on accepted placements,
        // and on landings. Reuse it for layout, hit and button updates.
        if followingPage, visibleHosts.isEmpty { core.setFollowFrame(hosted.flatMap { boundsNow($0) }) }
        keepSides()
        let out = core.placeHole(content: contentFrame)
        func local(_ r: CGRect) -> CGRect { r.offsetBy(dx: -contentFrame.minX, dy: -contentFrame.minY) }
        if holeKept { return placed(slot: out.slot, region: out.region) }
        let fill = out.fill.map { NSColor($0) } ?? .windowBackgroundColor
        switch out.ground {
        case .one(let hole, let radii):
            // (The ground drawn with its hole before the window's own background goes: no frame of it see-through elsewhere.)
            ground.show(color: fill, hole: hosted.map { local(reached(hole.offsetBy(dx: contentFrame.minX, dy: contentFrame.minY), $0)) } ?? hole, radii: radii)
            if panel.backgroundColor != .clear { panel.backgroundColor = .clear }
        case .several(var holes):
            if followingPage {
                var whose: [Int?] = []
                for i in holes.indices {
                    let r = holes[i].rect.offsetBy(dx: contentFrame.minX, dy: contentFrame.minY), its = paneHoles.first { $0.rect.contains(CGPoint(x: r.midX, y: r.midY)) }?.window
                    whose.append(its)
                    if let its { holes[i].rect = local(reached(r, its)) }
                }
                if Self.overlap(holes) {
                    let shares = window.pageRect.map(followShares) ?? [:]
                    holes = Self.apart(holes, whose.map { $0.flatMap { shares[$0] }.map(local) })
                }
                let seen = lastSeen()
                for (i, number) in whose.enumerated() where holes.count == whose.count {
                    if let own = visibleHosts.first(where: { $0.window == number }) {
                        holes[i].rect = Self.short(holes[i].rect, pane: own.rect, of: visibleHosts.flatMap { h in h.window == number ? [] : (seen[h.window] ?? []).map { (h.rect, local($0)) } })
                    }
                }
            }
            ground.show(color: fill, holes: holes)
            if panel.backgroundColor != .clear { panel.backgroundColor = .clear }
        case .none:
            fillsPanel(fill)
            ground.clear()
        }
        // (Behind a window-mode app's window, smaller than the page area: the page's colour, so what its window leaves
        // see-through in its own bounds, its rounded corners or a margin it draws nothing in, isn't a grey box around it.
        // Else the system's window colour, behind a full-screen app's glass.)
        updateWindowAppGround()
        defer { placePlates() } // (in the base's new colour)
        let behind = core.backdropGround && windowAppGround == nil ? fill : (hosted.flatMap { windowAppGrounds[$0]?.color } ?? NSColor.windowBackgroundColor)
        if let backdrop, backdrop.backgroundColor != behind { backdrop.backgroundColor = behind }
        if options.onDesktop, owner?.asWindow != true, window.backgroundColor != behind { window.backgroundColor = behind }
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
    // The ordinary windows on screen, from the front (Stage Manager's own left out, and what's too small to be one: the
    // bubble with a link's address).
    nonisolated static func ordinaryOrder() -> [Int] {
        guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] else { return [] }
        return list.compactMap { w in
            guard (w[kCGWindowLayer as String] as? NSNumber)?.intValue == 0, w[kCGWindowOwnerName as String] as? String != "WindowManager",
                  let b = w[kCGWindowBounds as String] as? [String: Double], b["Width"] ?? 0 >= 100, b["Height"] ?? 0 >= 60 else { return nil }
            return (w[kCGWindowNumber as String] as? NSNumber)?.intValue
        }
    }
    // (By number alone, a third of the whole list's time: a public C function that Swift leaves out, found by its name.)
    private typealias WindowNumbers = @convention(c) (UInt32, UInt32) -> Unmanaged<CFArray>?
    nonisolated private static let windowNumbers: WindowNumbers? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGWindowListCreate").map { unsafeBitCast($0, to: WindowNumbers.self) }
    nonisolated static func serverOrder() -> [Int] {
        if let list = windowNumbers?(CGWindowListOption.optionOnScreenOnly.rawValue, kCGNullWindowID)?.takeRetainedValue() {
            return (0..<CFArrayGetCount(list)).map { Int(bitPattern: CFArrayGetValueAtIndex(list, $0)) }
        }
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

    // macOS's own three buttons: only in its full screen, in the bar it shows at the top edge. A window's are the theme's.
    func syncButtons() {
        if isFullScreen, !enteringFirst, !revealing { window.restoreButtons() } else { window.hideButtons() }
    }

    // ---- the pointer (Margin's mouse monitors, the window server's coordinates: top left) ----

    // Whether the pointer goes through Margin's panel (to what it hosts) is the core's (`PageCore`).
    // The pointer as the last move left it (with whether a button was held): the harness's pointer (its moves are
    // the tests' own); the real one is read from the window server (`NSEvent.mouseLocation`).
    private var lastPointer: (at: CGPoint, buttonsDown: Bool)?
    private var heldAt = 0.0 // when an event last said a button was held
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
        if isBeyond(now.at) {
            setIgnoring(true)
            return hover(now.at, content: content, inside: false, buttonsDown: false)
        }
        setIgnoring(core.again(now.at, content: content))
        if wasIgnoring != ignoring {
            hover(now.at, content: content, inside: content.contains(now.at), buttonsDown: false)
        }
    }

    // (The menu bar down over this window's top too, where no band is over it.)
    private func isBeyond(_ at: CGPoint) -> Bool { beyond.contains { $0.contains(at) } || owner?.desktop?.barDown?.contains(at) == true }

    // Each pointer event: its way, its hover, the cut pane it's over and the position its page wants (one typed call).
    func pointerMoved(_ at: CGPoint, buttonsDown: Bool = PointerWatch.buttonsDown) {
        guard window.isVisible || options.harness else { return }
        lastPointer = (at, buttonsDown)
        if buttonsDown { heldAt = ProcessInfo.processInfo.systemUptime }
        let content = contentFrame
        if isBeyond(at), !buttonsDown || panel.ignoresMouseEvents {
            setIgnoring(true)
            if core.follows { pointerGone() }
            return hover(at, content: content, inside: false, buttonsDown: buttonsDown)
        }
        let out = core.moved(at, content: content, buttonsDown: buttonsDown, now: Diagnostics.now())
        setIgnoring(out.pass)
        hover(at, content: content, inside: out.inside, buttonsDown: buttonsDown)
        tell(out.push, held: buttonsDown)
    }
    private func tell(_ place: PageCore.Moved.Push?, held: Bool) {
        switch place {
        case .at(let x, let y): push(PageCore.pushMessage(.pointer, on: held, x: x, y: y))
        case .left(let x, let y): push(PageCore.pushMessage(.pointerLeft, on: held, x: x, y: y))
        case nil: break
        }
    }
    private func pointerGone() { if core.gone() { push(PageCore.pushMessage(.pointerLeft)) } }

    // Where the pointer is comes with its events, and not each is heard: the last of a fast move, sooner after the one before
    // than `pointerEvery`; any in Mission Control, or while a menu is tracked. The sidebar brought out by it stayed out then,
    // the pointer long gone, and a button stayed lit. So as long as a sidebar is out over the page, or something of Margin's is
    // lit under the pointer, and only then, it's looked at with no event, a few times a second.
    static let looksEvery = 0.12, litEvery = 0.5
    private var looks: Timer?
    private var coveredLooks = 0
    var pointerWatched: Bool { looks != nil }
    var harnessPointer: (at: CGPoint, buttonsDown: Bool, here: Bool)? // a test's: where it is with no event, and whether it's over Margin
    private func watchPointer() {
        let every = isClosed ? nil : core.follows ? Self.looksEvery : hoverLit ? Self.litEvery : nil
        guard every != looks?.timeInterval else { return }
        looks?.invalidate()
        looks = every.map { every in
            let timer = Timer(timeInterval: every, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.lookAtPointer() } }
            timer.tolerance = every / 5
            RunLoop.main.add(timer, forMode: .common)
            return timer
        }
    }
    private func lookAtPointer() {
        guard !isClosed else { return }
        let test = harnessPointer ?? lastPointer.map { (at: $0.at, buttonsDown: $0.buttonsDown, here: true) }
        // (A press Margin's own tap took has no button in its mask while it's down: as the last event said, unless a button
        // has come up since with no event of it heard, in Mission Control say. A drag stayed for good then.)
        let held = PointerWatch.buttonsDown || lastPointer?.buttonsDown == true && !PointerWatch.cameUp(since: heldAt)
        guard let now = options.harness ? test : (at: PointerWatch.location, buttonsDown: held, here: true) else { return }
        let content = contentFrame
        guard now.here, isUnder(now.at, held: now.buttonsDown, content: content) else {
            pointerGone()
            return hover(now.at, content: content, inside: false, buttonsDown: false)
        }
        let out = core.look(now.at, content: content, buttonsDown: now.buttonsDown, now: Diagnostics.now())
        setIgnoring(out.pass)
        if lastPointer?.at != now.at { hover(now.at, content: content, inside: out.inside, buttonsDown: now.buttonsDown) }
        lastPointer = (now.at, now.buttonsDown)
        tell(out.push, held: now.buttonsDown)
    }
    // Whether the pointer there is over this window as the person sees it: on the Desktop shown, not in Mission Control, no
    // other app's window (the Dock, a menu, a notification) in front of it for two looks.
    private func isUnder(_ at: CGPoint, held: Bool, content: CGRect) -> Bool {
        guard options.harness || window.isVisible, onCurrentSpace(), owner?.isHeld != true, owner?.over(self) == nil else { return false }
        guard !beyond.contains(where: { $0.contains(at) }) else { return false }
        guard !held, content.contains(at), options.onDesktop, !options.harness,
              NSApp.window(withWindowNumber: NSWindow.windowNumber(at: ScreenGeometry.topLeftPoint(at), belowWindowWithWindowNumber: 0)) == nil, !landsHere(at) else { coveredLooks = 0; return true }
        coveredLooks += 1
        return coveredLooks < 2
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
        watchPointer()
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
        // (What's painted over a hosted window, its buttons or its title bar, is that window's place, not Margin's own.)
        let p = CGPoint(x: at.x - contentFrame.minX, y: at.y - contentFrame.minY)
        let painted = buttonHits.contains { $0.contains(p) } && !hits.contains { $0.contains(p) }
        let onHits = !painted && slot?.hits.contains { $0.contains(at) } == true
        let here = options.harness || (window.isVisible && onCurrentSpace())
        // (On another display: the one in use from here on. On the Desktop no press makes a window the key one.)
        if options.onDesktop, here, let owner, owner.front !== self, owner.over(self) == nil, contentFrame.contains(at), landsHere(at) { owner.uses(self) }
        guard owner?.over(self) == nil else { return } // (under another window of Margin's: nobody pressed it)
        // (A browser's panel closes at a press in its page, but not at one in Margin. A menu of the panel's reaches past it: that press isn't Margin's.)
        if let hung = owner?.hungOver?()?.rect, contentFrame.contains(at), !hung.contains(at), onPanel(at) { owner?.shutToolbar?() }
        let route = core.pressRoute(at, onHits: onHits, pageArea: window.pageRect, card: cardHole, here: here)
        switch route == .none || landsHere(at) ? route : .none {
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

    // Whether it lands in Margin itself.
    private func onPanel(_ at: CGPoint) -> Bool {
        guard !options.harness else { return true }
        let n = NSWindow.windowNumber(at: ScreenGeometry.topLeftPoint(at), belowWindowWithWindowNumber: 0)
        return n == panel.windowNumber || n == window.windowNumber
    }
    // Whether a press there lands in Margin or in what it shows: not in a menu or a panel that reaches over the page, nor in
    // another app's window over it. (A menu of one pane's app over the other pane: that pane's app came in front at the press
    // in it, and the menu closed with nothing picked. The pane's own app's is that pane's.)
    private func landsHere(_ at: CGPoint, only: Int? = nil) -> Bool {
        guard options.onDesktop, !options.harness else { return true }
        let n = NSWindow.windowNumber(at: ScreenGeometry.topLeftPoint(at), belowWindowWithWindowNumber: 0)
        if n <= 0 || n == window.windowNumber || n == panel.windowNumber { return true }
        if let only { return n == only }
        if n == hosted || visibleHosts.contains(where: { $0.window == n }) || owner?.secondWindows().contains(n) == true { return true }
        // (A menu, above the ordinary windows, is no pane's: the left page's over the right one, both Safari's.)
        func pid(_ n: Int?, menus: Bool = true) -> Int? {
            guard let n, let w = (CGWindowListCopyWindowInfo([.optionIncludingWindow], CGWindowID(n)) as? [[String: Any]])?.first else { return nil }
            return menus || w[kCGWindowLayer as String] as? Int == 0 ? w[kCGWindowOwnerPID as String] as? Int : -1
        }
        return pid(n, menus: false).map { $0 == pid(visibleHosts.last { $0.rect.contains(at) }?.window ?? hosted) } ?? true
    }

    // (What the core decided, carried out: `ignoring` is the core's.)
    private func setIgnoring(_ on: Bool) {
        if panel.ignoresMouseEvents != on { panel.ignoresMouseEvents = on }
    }

    // ---- the keys (Margin's UI never makes the hosted app inactive) ----

    // A field of Margin's wants the keys (the page's `focus`): the panel key, the web view its first responder, Margin
    // not made the front app (a non-activating panel can be key while another app is: the hosted app keeps its active
    // look). The panel can be key ONLY then, or with nothing shown (`emptyKeys`): never because Margin was activated (check10's run of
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
        // (On another Desktop than the one in use: made key there, macOS went to it. It asks once it's the one in use, `used`.)
        guard owner?.isAside(self) != true else { return }
        guard !hasKeys || !panel.isKeyWindow else { return }
        hasKeys = true
        keysOver = frontApps()
        keyAsks += 1
        Diagnostics.note("Margin's window \(id): a field of Margin's has the keys (its panel key\(appActive() ? "" : ", the app in front still the front app"))")
        guard !options.harness else { return } // (a test's panel is never made key: it would take the person's keys)
        panel.makeKey()
        // (The last resort, said: the panel still not key a moment later, so typing would go to the app under it.
        // Margin made the front app through Accessibility, which deactivates that app: never expected.)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in
            guard let self, !self.isClosed, self.isShown, self.panel.isVisible, self.pageWantsKeyboard, !self.panel.isKeyWindow, self.owner?.isAside(self) != true, self.owner?.own?.arriving != true else { return }
            self.lastResorts += 1
            let made = AXUIElementSetAttributeValue(axApp(getpid()), kAXFrontmostAttribute as CFString, kCFBooleanTrue) == .success
            Diagnostics.warn("Margin's window \(self.id): its panel didn't become key for a field of Margin's (\(self.fullScreenState)): Margin made frontmost through Accessibility as a last resort (\(made ? "asked" : "refused"))")
            self.panel.makeKey()
            if self.panel.firstResponder !== self.webView { self.panel.makeFirstResponder(self.webView) }
        }
    }

    // What Margin itself brings in front takes the keys with it, a field of Margin's in use or not: a name double-clicked whose
    // tab isn't the one in front was left at once, and a palette opened while an app loads typed into that app. Back to the
    // field each time, that app the front one still. Not once it's pressed there (its button is down as the keys go).
    private(set) var keysKept = 0
    private func keepsKeys() -> Bool {
        guard let desktop = owner?.desktop, desktop.bringsFront() else { return false }
        if NSEvent.pressedMouseButtons != 0, let page = window.pageRect, page.contains(ScreenGeometry.topLeftPoint(NSEvent.mouseLocation)) { return false }
        DispatchQueue.main.async { [weak self] in
            guard let self, !isClosed, hasKeys, pageWantsKeyboard, !panel.isKeyWindow, owner?.desktop?.away != true else { return }
            keysKept += 1
            if keysKept == 1 || keysKept % 50 == 0 { Diagnostics.note("Margin's window \(id): what it brought in front took the keys from a field of Margin's: the field's again (\(keysKept) so far)") }
            panel.makeKey()
        }
        return true
    }

    // macOS's ⌘` in a field of Margin's turns the windows under it, the keys gone with them: back to the field. Only when
    // those windows did change places: Spotlight takes the keys with ⌘ held too.
    private var keysOver: [Int] = []
    private func frontApps() -> [Int] {
        guard options.onDesktop, !options.harness, let owner else { return [] }
        let its = Set(owner.heldWindows()).union(owner.secondWindows())
        return Array(Self.serverOrder().filter(its.contains).prefix(2))
    }
    private func panelLostKeys() {
        guard options.onDesktop, hasKeys, pageWantsKeyboard, !keepsKeys(), CGEventSource.flagsState(.combinedSessionState).contains(.maskCommand), NSEvent.pressedMouseButtons == 0 else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.03) { [weak self] in
            guard let self, !isClosed, hasKeys, pageWantsKeyboard, !panel.isKeyWindow, owner?.desktop?.away != true, frontApps() != keysOver else { return }
            keysOver = frontApps()
            panel.makeKey()
        }
    }

    // Nothing shown and Margin in front itself (its launcher pressed after Clear, its Dock icon): the keys are its panel's, no
    // field in use, so ⌘Z and Tab reach the sidebar. AppKit gave them to a stop, which is deaf: ⌘Z did nothing until a field
    // had been used once (2026-12-28). Let go of as a page is shown (`applyPage`).
    nonisolated static func keepsEmptyKeys(onDesktop: Bool, inFront: Bool, empty: Bool, coming: Bool, fieldWantsKeys: Bool, otherWindowKey: Bool, modal: Bool) -> Bool {
        onDesktop && inFront && empty && !coming && !fieldWantsKeys && !otherWindowKey && !modal
    }
    private func emptyKeys() {
        let key = NSApp.keyWindow
        guard !options.harness, !isClosed, isShown, panel.isVisible, turn == nil, owner?.desktop?.away != true, owner?.over(self) == nil,
              Self.keepsEmptyKeys(onDesktop: options.onDesktop, inFront: NSApp.isActive && isSeen, empty: hosted == nil && pageState == .empty,
                                  coming: waits || loadingLabel != nil || showingLabel != nil, fieldWantsKeys: pageWantsKeyboard,
                                  otherWindowKey: key != nil && key !== panel && !(key is TurnStop), modal: NSApp.modalWindow != nil) else { return }
        panel.allowKey = true
        if panel.firstResponder !== webView { panel.makeFirstResponder(webView) }
        if !panel.isKeyWindow { panel.makeKey() }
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
    var handBack: (pid_t) -> Void = { MarginWindowController.activate($0) }
    static func activate(_ pid: pid_t) {
        guard let app = NSRunningApplication(processIdentifier: pid), !app.isTerminated else { return }
        NSApp.yieldActivation(to: app)
        app.activate(from: NSRunningApplication.current, options: [])
    }
    private(set) var handBacks: [pid_t] = []
    // (Something of Margin's that wants them still, the color panel a file chooser was opened from: the app is the active
    // one again and nothing more, the keys the panel's a moment later. Its window was key for the app's activation, and
    // the page, which never let go, wouldn't ask again: Escape and ⌘Z went to the app until 2026-12-28.)
    func keysBack(_ why: String) {
        guard let hosted, pageState == .shown else { return keysAgain() }
        if !pageWantsKeyboard { letGoKeys() }
        keysGivenBack += 1
        if keysGivenBack == 1 || keysGivenBack % 200 == 0 { Diagnostics.note("Margin's window \(id): the keys back to the app shown: \(why) (\(keysGivenBack) so far)") }
        if let pid = hostedPid(hosted) {
            handBacks.append(pid)
            if handBacks.count > 50 { handBacks.removeFirst(handBacks.count - 50) }
            if !options.harness, owner?.desktop?.atFilm() != true { handBack(pid) } // (at its film: not there)
        }
        if pageWantsKeyboard { return keysAgain() }
        owner?.onFieldClosed?(self)
    }

    // The keys taken again for a field or a panel of Margin's that never let go of them (nothing if none wants them then).
    static let keysAgainAfter: TimeInterval = 0.05
    func keysAgain() {
        guard pageWantsKeyboard else { return }
        let again = { [weak self] in
            guard let self, !self.isClosed, self.pageWantsKeyboard, !self.panel.isKeyWindow, self.owner?.desktop?.away != true else { return }
            self.takeKeys()
        }
        if options.harness { return again() } // (a test's clock: at once)
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.keysAgainAfter, execute: again)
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
        if owner?.panelTapClaimed(number: number) == true {
            deliveredPresses += 1
            // (macOS never saw it, so it raised nothing: another app stayed in front of Margin, with the keys. Once the page
            // has said what the press opened: a palette would lose the keys again, a menu would close.)
            if options.onDesktop, owner?.desktop?.away == true {
                DispatchQueue.main.asyncAfter(deadline: .now() + Self.pressSettle) { [weak self] in
                    guard let self, !self.isClosed, !self.pageWantsKeyboard, let owner = self.owner, owner.desktop?.away == true, !owner.menuOpenLately else { return }
                    owner.desktop?.comeBack()
                }
            }
            return
        }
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

    // Margin's own menu item run while it's the front app (clicked from its Dock icon, ⌘-Tab): the app shown gets
    // the activation back (a field the item opened takes the keys from the panel without it).
    func menuItemRan() {
        guard appActive(), hosted != nil, pageState == .shown else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.pressSettle) { [weak self] in
            // (On the Desktop a field it opened, the palette's, keeps the keys with Margin in front: given to the app shown
            // and taken again 60 ms later, 2026-12-23.)
            guard let self, self.appActive(), !(options.onDesktop && pageWantsKeyboard) else { return }
            self.keysBack("a menu item of Margin's ran")
        }
    }

    // ---- the window ----

    private var drawsFullScreen: Bool { isFullScreen || enteringFirst }
    var mode: String { drawsFullScreen ? "fullscreen" : "windowed" }
    // The one in front, its page's word for its buttons' look: over the display, while Margin or an app it holds is the front
    // app (of several, the one in use); as a window, while it has the keys.
    private var inFront: Bool {
        guard let owner else { return true }
        if options.onDesktop { return owner.desktop?.away != true && owner.front === self }
        return drawsFullScreen || window.isKeyWindow || panel.isKeyWindow
    }
    private var frontSaid: Bool? // as its page has it: every list says it
    // (The core's: page/push.rs `windows_list`.)
    var windowsJSON: String {
        let front = inFront
        frontSaid = front
        return PageCore.windowsList(window: id, fullScreen: drawsFullScreen, focused: front)
    }
    func sayWindows() {
        let json = windowsJSON
        push(#"{"type":"windows","list":"# + json + "}")
        stateSent?.windows = json
    }
    func sayFront() { if !isClosed, asked, inFront != frontSaid { sayWindows() } }

    func fullScreenChanged(_ on: Bool) {
        guard on != isFullScreen else { return }
        isFullScreen = on
        if on { StartTrace.mark("its window over the display") }
        Diagnostics.note("Margin's window \(id): \(on ? "in full screen (its own Space)" : "windowed")")
        // (In full screen the base never takes the mouse: everything that does is the panel's. Windowed, its buttons. On
        // the Desktop too, so no click goes through it to another app's window behind.)
        window.ignoresMouseEvents = on && !options.onDesktop
        if !on, hosting { owner?.onLeftFullScreen?(self) } // (hosting needs its own Space: HostedSession.swift)
        sayWindows()
        updatePage()
        syncButtons()
        keepFront()
        if on {
            askedUnseen = false
            retryTimer?.invalidate()
            retryTimer = nil
            retry.entered()
            waitingSaid = nil
            if enteringFirst, !panelHeld || !panel.isVisible { revealMark = nil }
            attachPanel("in full screen")
            if enteringFirst {
                if let mark = revealMark {
                    if isReady, atLaunchSize, mark == drawnMark, core.drawnThrough(mark) {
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
        if options.onDesktop {
            if owner?.asWindow != true { owner?.desktop?.enter() }
            fillDisplay()
            orderIn()
            attachPanel("over the display")
            DispatchQueue.main.async { [weak self] in self?.fullScreenChanged(true) }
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
        if options.onDesktop { return true }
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
            orderIn()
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
        orderIn()
        attachPanel("shown, see-through until it's in full screen")
    }

    // Margin became active (MarginWindows), or the current Space changed: macOS may take it now.
    func appBecameActive() {
        tryFullScreen("Margin active")
        // (Taken for picked, that one brought its page back in front, and macOS its Desktop, as another window's had just opened.)
        guard owner?.isAside(self) != true else { return }
        guard options.onDesktop, turn == nil else { return stopsOpen(true) }
        cameBack()
        stopsOpen(true, after: 0.5) // (AppKit picks its key window a few ms after this.)
        emptyKeys()
    }
    func appResignedActive() { if options.onDesktop { stopsOpen(true) } }
    func returnKeys(looks: [TimeInterval] = [0, 0.03, 0.15, 0.5]) { lookBack(looks: looks) }
    func spaceChanged() {
        // (Its page out and its Space the current one: back in at once, then out again later only if it stays hidden.)
        if pageOut, onCurrentSpace() { pageIn("its Space current"); visibilityChanged("its Space current") }
        tryFullScreen("the Space changed")
        if isFullScreen, !options.harness, window.isOnActiveSpace {
            if options.onDesktop, !isClosed { fillDisplay() } // (made while another app's full screen was shown, it couldn't tell the menu bar's height)
            attachPanel("the Space changed")
        }
        lookBack()
    }

    // Its Space shown again (back from another app's full screen by a swipe, ⌘-Tab or Mission Control): macOS makes the
    // Space's owner, Margin, the active app, never the app shown in it (it has no Dock icon), so that app looked
    // inactive and its keys were Margin's until a click (2026-11-20). The keys go back to it, as after macOS's
    // menu bar. Looked at `backLooks` after the change (the activation can come after it), once at most per change;
    // never while a field or menu of Margin's wants them, another window of Margin's has them (the quit prompt, a file
    // picker, a sheet), or the menu bar's own watch runs.
    nonisolated static let backLooks: [TimeInterval] = [0.15, 0.5]
    nonisolated static let openedLooks: [TimeInterval] = [0.15, 0.5, 1.5] // (opened again: the workspace can say so that late)
    nonisolated static func handsBackOnReturn(onActiveSpace: Bool, fullScreen: Bool, appShown: Bool, marginFront: Bool, fieldWantsKeys: Bool,
                                              otherWindowKey: Bool, modal: Bool, barWatched: Bool) -> Bool {
        onActiveSpace && fullScreen && appShown && marginFront && !fieldWantsKeys && !otherWindowKey && !modal && !barWatched
    }
    private var returnsKeys: Bool {
        let key = NSApp.keyWindow
        return Self.handsBackOnReturn(onActiveSpace: options.harness || isSeen, fullScreen: isFullScreen,
                                      appShown: hosted != nil && pageState == .shown,
                                      marginFront: appActive() || owner?.desktop?.marginFront() == true,
                                      fieldWantsKeys: pageWantsKeyboard, otherWindowKey: key != nil && key !== window && key !== panel && !(key is TurnStop),
                                      modal: NSApp.modalWindow != nil || (owner?.menusTracking ?? 0) > 0,
                                      barWatched: owner?.desktop?.hovering == true)
    }
    private var backLook = 0 // the Space change being looked at (a newer one replaces it)
    private(set) var returnHandBacks = 0 // the keys given back as its Space was shown again (the tests read it)
    private func lookBack(looks: [TimeInterval] = MarginWindowController.backLooks) {
        backLook += 1
        let look = backLook
        for delay in looks {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                guard let self, self.backLook == look, !self.isClosed else { return }
                // (Another item on its way in: the keys go to that one, and the later looks see to it. Given to the one
                // before, it came back in front and the switch took 0.8 s.)
                guard self.owner?.switching() != true, self.owner?.isAside(self) != true else { return }
                guard self.returnsKeys else { return }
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
        if !NSApp.isActive || !window.isKeyWindow || !isSeen {
            activate("its full screen asked (macOS takes the toggle only for the active app)")
            orderIn()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.window.toggleFullScreen(nil) }
            return
        }
        window.toggleFullScreen(nil)
    }

    // For the log when it doesn't happen (numbers only).
    var fullScreenState: String {
        "active \(NSApp.isActive), key \(window.isKeyWindow), on the current Space \(isSeen), visible \(window.isVisible), full screen \(isFullScreen)"
    }

    // Its display changed (a monitor connected or gone, the lid closed, another resolution; or its window moved to another
    // display): the backdrop at that display's frame, its page measured again, and its page area told to the session even
    // if its rect reads the same, so the one shown is placed again for the new display: the placement carries the
    // display. Before (2026-11-25):
    // on a bigger monitor Margin's window stayed at the laptop's size, the rest of the display blank.
    // Only when its display's frame changed since it last looked (macOS says it several times for one change, the first
    // still with the old display, and for changes that leave its display as it was); another display of the same size
    // counts (the backdrop goes where it is).
    private var displaySeen: CGRect?
    func staysOnDisplay() { if options.onDesktop, isFullScreen, !isClosed { fillDisplay() } }
    func displayChanged(_ why: String) {
        if hoverLink != nil { preferHoverRate(hoverHz) }
        // (Its display gone, or moved in the arrangement: macOS leaves a window that can't be moved where it was, on none.)
        staysOnDisplay()
        guard !isClosed, let d = displayFrame, d != displaySeen else { return }
        displaySeen = d // (its first look acted on too: the engine takes a display it has already as nothing)
        Diagnostics.note("Margin's window \(id): \(why) (its display \(Int(d.width))×\(Int(d.height)))")
        syncBackdrop(why)
        fitPanel(why)
        updatePage()
        if hosting { owner?.onPageRect?(self, window.pageRect) }
    }
    func windowDidChangeScreen(_ notification: Notification) { displayChanged("its window moved to another display") }
    // The panel (its web view with it) at the interface's frame where it isn't with no resize of the window: its display
    // changed (looked at as hosting goes on or off too). Its page measures again at the new size.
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
        heldInPlace()
        if (enteringFirst || revealing) && panel.frame.size != window.frame.size { revealMark = nil }
        if panel.frame != interfaceFrame { panel.setFrame(interfaceFrame, display: true) }
        // (Out of its window, its page follows the size all the same: laid out at it when it's back.)
        if pageOut, let content = panel.contentView, webView.frame != content.bounds { webView.frame = content.bounds }
        updatePage()
        syncButtons()
    }
    func windowDidChangeOcclusionState(_ notification: Notification) {
        visibilityChanged(visible() ? "its window on screen" : "its window hidden")
        owner?.desktop?.comesInView(window.occlusionState.contains(.visible))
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
    lazy var visible: () -> Bool = { [weak self] in
        guard let self else { return false }
        return self.window.occlusionState.contains(.visible) || self.panel.occlusionState.contains(.visible)
    }

    lazy var hasDesktop: () -> Bool = { [weak self] in self.map { $0.window.isVisible && $0.owner?.own?.all[$0.desk] != nil } ?? false }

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
        guard due["takeOut"] as? Bool == true, owner?.over(self) == nil else { return } // (under another Margin window it stays: turned to, it has to be there in that frame)
        // (On a Desktop of its own it stays too: Mission Control's picture of that one would have a bare sidebar.)
        guard !hasDesktop() else { return }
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

    func windowDidMove(_ notification: Notification) { heldInPlace(); if panel.frame != interfaceFrame { panel.setFrame(interfaceFrame, display: false) }; updatePage() }
    func windowWillEnterFullScreen(_ notification: Notification) {
        if enteringFirst { window.hideButtons() }
        willEnterAt = Date()
        StartTrace.mark("macOS's slide begins (will enter full screen)")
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
        owner?.becameKey(self); keepFront(); syncButtons(); sayFront()
        tryFullScreen("its window key")
    }
    func windowDidBecomeMain(_ notification: Notification) { keepFront(); tryFullScreen("its window main") }
    func windowDidResignKey(_ notification: Notification) { syncButtons(); sayFront() }
    func windowWillClose(_ notification: Notification) { owner?.closed(self) }

    // Closed by its close button (or Close Window) while it hosts: only this window goes, Margin keeps running, the
    // apps and pages it showed stay open (tabs of their spaces, not of a window). The one shown is parked first, while
    // this window's Space is still there (never left on a Desktop or in a Space macOS takes down), then the window
    // closes; held `closeWait` at most (closed anyway then: the session parks it once it can).
    private(set) var closeHeld = false
    // On the Space shown as its close began (its Space can be gone by the time it closes): `MarginWindows.closed`.
    private(set) var closedWhereLooked = false
    // A private one: its pages before it, each by its own window's close. One that asks something stays, in front for its answer,
    // and this window with it (the person closes it again after).
    private(set) var pagesClosing = false
    private var pagesClosed = false
    private func closesPages() -> Bool {
        guard isPrivate, !pagesClosed, let closes = owner?.onClosesPages else { return false }
        if pagesClosing { return true } // (pressed again meanwhile)
        pagesClosing = closes(self) { [weak self] gone in
            guard let self, !isClosed else { return }
            pagesClosing = false
            guard gone else { return Diagnostics.note("Margin's window \(id): stays: a page of it is still there") }
            pagesClosed = true
            if windowShouldClose(window) { window.close() }
            pagesClosed = false
        }
        if pagesClosing { Diagnostics.note("Margin's window \(id): closing, its private pages first") }
        return pagesClosing
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if closesPages() { return false }
        if !closeHeld { closedWhereLooked = isSeen }
        // (The last one on the Desktop: all Margin holds goes first, never seen there without it.)
        // (With a Desktop of its own that goes with it, under the cover.)
        let last = owner?.holdsAway(self) == true, takes = !last && owner?.takesDesktop(self) == true
        guard hosting || last || takes, let hold = owner?.onClosing else { return true }
        if closeHeld { return false } // (pressed again while held: it closes once that's done)
        closeHeld = true
        var done = false
        let finish: () -> Void = { [weak self] in
            guard !done, let self, !self.isClosed else { return }
            done = true
            let closes = { if !self.isClosed { self.window.close() } }
            if takes, let owner = self.owner { return owner.leavesDesktop(self, closes) }
            guard last else { return closes() }
            Task { if let owner = self.owner { await owner.holdAway(closes) } else { closes() } }
        }
        Diagnostics.note("Margin's window \(id): closing \(hosting ? "while it hosts: what it shows parked first" : "with apps parked in its Space: given back first")")
        let goes = { [options] in
            hold(self, finish)
            DispatchQueue.main.asyncAfter(deadline: .now() + options.closeWait) { finish() }
        }
        // (On a Desktop of its own the last one's under the cover first: gone before it was whole, the app shown left its page
        // bare for some frames.)
        if !(last || takes && isSeen) || owner?.own?.covers(goes) != true { goes() }
        return false
    }

    // ---- the menu's actions ----

    // (`held`: a menu item's key held down, its repeats: told to the page as a hot key's are.)
    func run(_ action: MarginMenuAction, held: Bool = false) {
        switch action.effect {
        case .page(let json): push(held ? MarginMenuAction.held(json) : json)
        case .source("closeTab") where hasTabSelection:
            // The page owns the exact selection. A late command after it changed must
            // never fall through to closing an unrelated foreground tab.
            push(#"{"type":"command","name":"close-selection"}"#)
        case .source(let type): ask(type, [:])
        case .settings: ask("openLauncher", ["settings": true]) // (as the command bar's Settings opens them)
        case .newWindow: _ = owner?.openNew(from: self)
        case .newPrivateWindow: _ = owner?.openNew(from: self, private: true)
        case .closeWindow: closeByPerson()
        case .about: owner?.showAbout()
        case .minimize: minimize()
        }
    }

    // Closed as its close button closes it: held while what it hosts is parked and its Space's apps given back
    // (`windowShouldClose`), closed at once with nothing to hold.
    func closeByPerson() {
        Diagnostics.note("Margin's window \(id): Close Window")
        if windowShouldClose(window) { window.close() }
    }

    // Put away, the person back where they were, Margin a click away in the Dock. Over the display (its look always): as Hide
    // Margin does it, all it holds with it, its window on a Desktop of its own never one of the Dock's. As a window: into the Dock.
    private(set) var minimized: [String] = [] // (which way; the tests')
    func minimize() {
        let hides = options.onDesktop || isFullScreen
        Diagnostics.note("Margin's window \(id): Minimize (\(hides ? "Margin hidden" : "into the Dock"))")
        minimized.append(hides ? "hidden" : "dock")
        if minimized.count > 20 { minimized.removeFirst() }
        guard !options.harness else { return } // (a test's window never leaves its place)
        if hides { owner?.hide() } else { window.miniaturize(nil) }
    }

    // ---- the page ----

    // A push that changes what the page area shows (its card's state, the hosted windows' frames, the page hosted or
    // sliding, the panes' minimums, a pane's loader or failure): numbered (`{"seq":n,…}`, core page/drawn.rs), its page
    // saying once it drew it (`drawn`), which a switch's freeze waits for (HostEngine `layoutDrawn`). Not said: no number.
    func pushLayout(_ json: String) {
        guard asked, !untold else { return }
        sendState() // (its number before this one's)
        if gathered != nil { gathered?.append(json) } else { send(core.tagPush(json) ?? json) }
    }
    // The last number given to a push of its page's, what's still waiting to be sent among them.
    private var drawnMark: UInt64 {
        sendGathered()
        sendState()
        return core.drawnMark
    }

    // The layout pushes of one change (Settings opened over what was hosted: the page hosted no more, sliding again, its card's
    // state) as one message with one number, `{ type: 'together', parts }`: its page takes them one after another and draws
    // once (host/overlay.ts). Anything else said meanwhile, or their number read, sends the ones before it first.
    private var gathered: [String]?
    private func together(_ change: () -> Void) {
        guard gathered == nil else { return change() }
        gathered = []
        change()
        sendGathered()
        gathered = nil
    }
    private func sendGathered() {
        guard let parts = gathered, let first = parts.first else { return }
        gathered = []
        let json = parts.count == 1 ? first : #"{"type":"together","parts":["# + parts.joined(separator: ",") + "]}"
        let tagged = core.tagPush(json)
        send(tagged ?? json, notes: parts.map { tagged == nil ? $0 : #"{"seq":"# + "\(core.drawnMark)," + $0.dropFirst() })
    }
    // During a handoff the base window can still be ordered in on the old
    // Space. Only the panel containing WebKit can supply the two frames the
    // layout acknowledgement needs. Keep its mark pending while occluded.
    lazy var panelCanDraw: (MarginPanel) -> Bool = { [harness = options.harness] panel in
        harness || (panel.isVisible && panel.isOnActiveSpace && panel.occlusionState.contains(.visible))
    }

    func layoutMark() -> Int? {
        guard asked, isReady, !isClosed, !pageOut, webView.window === panel else { return nil }
        let mark = drawnMark
        guard mark > 0, !core.drawnThrough(mark) else { return nil }
        guard panelCanDraw(panel) else {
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
        // (A download link pressed in its page: Downloads', which has it offered here the first time.)
        if json.hasPrefix(#"{"type":"downloadAsked""#) {
            if isPrivate { return } // (never said of one there)
            if owner?.downloads.asked() == true { push(#"{"type":"hostNote","kind":"downloads"}"#, kept: true) }
            return
        }
        push(json, kept: true)
    }
    // What the tests' list keeps of a push: a small one whole, as they read it (a toast, a peek, a note); a large one (a
    // state, a theme: 168 kB and 298 kB with a large library) as its head, its type in it, and its size. 2026-12-06, the
    // memory pass: the list held 27 whole states, 4.9 MB of Margin's own memory, for nothing the tests read.
    nonisolated static func pushedNote(_ json: String) -> String {
        let size = json.utf8.count
        guard size > 4096 else { return json }
        return String(json.prefix(200)) + "… (\(size) bytes)"
    }
    func push(_ json: String, kept: Bool, kind: String = "pagePicture") {
        guard asked else { return } // its hello, when it asks, has this already
        sendGathered() // (what changed before it, first)
        sendState()
        send(json, notes: [kept ? Self.pushedNote(json) : #"{"type":"\#(kind)"}"#])
    }
    // (`notes`: what the tests' list keeps of it.)
    private func send(_ json: String, notes: [String]? = nil) {
        let notes = notes ?? [Self.pushedNote(json)]
        pushes += notes.count
        pushed += notes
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
    // (A private window's: dark always, whatever its space or the system says.)
    func followAppearance() {
        if isPrivate {
            if webView.appearance?.name != .darkAqua { webView.appearance = Self.privateDark }
            return
        }
        guard let owner, appearanceHeld == nil else { return }
        let name: NSAppearance.Name? = owner.source.spaceAppearance(window: id).map { $0 == .dark ? .darkAqua : .aqua }
        guard webView.appearance?.name != name else { return }
        webView.appearance = name.flatMap { NSAppearance(named: $0) }
    }
    private static let privateDark = NSAppearance(named: .darkAqua)
    // Kept as it is while a space's own theme comes in over the one before, which is still in sight (ui/next-space.ts): it
    // went from dark to light, or back, all at once first. Followed as the page lets go, or `appearanceHeldFor` later.
    private var appearanceHeld: DispatchWorkItem?
    static let appearanceHeldFor: TimeInterval = 3
    func pageHoldsAppearance(_ on: Bool) {
        appearanceHeld?.cancel()
        appearanceHeld = nil
        guard on, !isClosed else { return followAppearance() }
        let over = DispatchWorkItem { [weak self] in self?.pageHoldsAppearance(false) }
        appearanceHeld = over
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.appearanceHeldFor, execute: over)
    }

    // The source's state changed: drawn again; its theme too, if that changed (another theme chosen, or this window
    // showing a space with another theme), and its light or dark first.
    // By its space and what it shows, in the Window menu and to VoiceOver: several were all "Margin". (Never the panel's own
    // title: Mission Control draws that under the window.) A private one: that alone, never what it shows.
    private func named(_ title: String?) {
        let title = isPrivate ? Self.privateTitle : title ?? "Margin"
        guard window.title != title else { return }
        window.title = title
        panel.setAccessibilityTitle(title)
    }
    static let privateTitle = "Private Window"

    // One change is several calls (the library's, the session's, the settings'), each the whole state again: it waits, and is
    // sent once, as the core's call that made it ends or with the turn (MarginWindows `sourceChanged`, `sendStates`), and
    // never after anything else its page is told, nor after its last number is read (`drawnMark`: a switch's freeze let go
    // before the new layout is drawn would show the one before).
    func stateChanged() { if asked { stateWaits = true } }

    func sendState() {
        guard stateWaits else { return }
        stateWaits = false
        guard asked, let owner else { return }
        sendGathered()
        followAppearance()
        saySystemAppearance()
        named(owner.windowTitle(self))
        let state = owner.source.stateText(window: id, icons: false), windows = windowsJSON, icons = owner.source.iconsRev
        // (The same as it has: nothing to draw, and no number taken for it. Its icons only when they're others.)
        if stateSent?.state != state || stateSent?.windows != windows || stateSent?.icons != icons {
            let whole = stateSent?.icons == icons ? state : owner.source.stateText(window: id)
            stateSent = (state, windows, icons)
            // (Numbered as a layout push: it draws the row in front and the layout of what's picked, which a pick's hold of
            // the screen waits for, margin-core session/screen.rs.)
            send(#"{"seq":"# + String(core.drawnTag()) + #","type":"state","state":"# + whole + #","windows":"# + windows + "}")
        }
        followTheme()
    }

    // A package told to its page; one of Margin's own with what its build made of it (`clean`: beside the package, never in it),
    // the first time: the page keeps those it has read.
    private var cleanSaid: Set<String> = []
    private func followTheme() {
        guard let owner else { return }
        let space = owner.source.spaceTheme(window: id), worn = owner.themeWorn(space)
        if let theme = owner.theme(id, space), theme != themeSent || worn != wornSent { sayTheme(theme, worn) }
    }
    private func sayTheme(_ theme: String, _ worn: String?) {
        themeSent = theme
        wornSent = worn
        let clean = cleanSaid.contains(theme) ? nil : cleanTheme(theme)
        if clean != nil { cleanSaid.insert(theme) }
        push(#"{"type":"theme","theme":"# + theme + (clean.map { #","clean":"# + $0 } ?? "") + wornJSON + "}")
    }
    // (A theme's id: nothing in it to escape.)
    private var wornJSON: String { wornSent.map { #","worn":""# + $0 + #"""# } ?? "" }
    func cleanTheme(_ package: String) -> String? { owner?.cleanTheme(package) }

    // A stored theme changed under the same id (a linked folder's theme stored again, docs/THEME-STORE.md §1): drawn
    // again if it's the one this window draws.
    func themeStored() {
        if asked { followTheme() }
    }
    // Its page waits for a theme it asked to be kept (Use Theme): the next is sent even if it's the package drawn before,
    // as when a file is imported a second time.
    func themeAwaited() { themeSent = nil }

    // A private window's page: what the core's list has and nothing else, asked before anything here answers it, and always as
    // that window (`private-window-tests.swift` reads every name answered in this file and in HostedSession.swift).
    static let notPrivately: JSONObject = ["ok": false, "code": "refused", "error": "Not in a private window."]
    private func privately(_ type: String, _ payload: inout JSONObject) -> Bool {
        guard isPrivate else { return true }
        payload["windowId"] = id
        return owner?.source.mayPrivately(window: id, type) == true
    }

    @discardableResult func ask(_ type: String, _ payload: JSONObject) -> JSONObject? {
        var payload = payload
        guard privately(type, &payload) else { return Self.notPrivately }
        // (Its Settings record a shortcut, or are done: Margin's own keys let go meanwhile, so the page hears them.)
        if type == "keys.recording" { recordsKeys(payload["on"] as? Bool == true); return nil }
        if payload["windowId"] == nil { payload["windowId"] = id }
        asks.append(type)
        defer { owner?.sendStates() } // (what it changed is there before its answer is)
        return owner?.source.perform(type, payload)
    }

    private(set) var recordingKeys = false
    private func recordsKeys(_ on: Bool) {
        guard on != recordingKeys else { return }
        recordingKeys = on
        owner?.onRecordsKeys?()
    }

    func pageHello() -> String {
        hasTabSelection = false
        asked = true
        // (Its page's script runs: its first entry into full screen asked now, after this answer, so the slide comes while
        // the page draws: `enterFirst`.)
        if !firstAsked, !options.harness { DispatchQueue.main.async { [weak self] in self?.enterFirst("its page's script runs") } }
        sidebarResizing(false) // (a page loaded again mid-drag never says it's over)
        recordsKeys(false) // (nor that it stopped recording)
        guard let owner else { return "null" }
        appearanceHeld?.cancel()
        appearanceHeld = nil // (a page loaded again never lets go)
        followAppearance() // (before the page draws anything: its first frame is in the space's light or dark)
        // (The facts this window reads, in the order the Swift read them; the hello itself the core's: its fields, their
        // order, the card's state and words, core/page/hello.rs.)
        let state = owner.source.stateText(window: id)
        stateWaits = false
        stateSent = (owner.source.stateText(window: id, icons: false), windowsJSON, owner.source.iconsRev)
        let windows = windowsJSON, themes = owner.themes(), apps = owner.apps()
        let spaceTheme = owner.source.spaceTheme(window: id), theme = owner.theme(id, spaceTheme)
        themeSent = theme
        wornSent = owner.themeWorn(spaceTheme)
        hostedFrameSent = hostedFrameJSON
        panesCoverSent = core.panesCoverMessage // (in the hello: the core's, `panesCover`)
        // (Not in the hello: said once it's answered, the page up to take it.)
        groundHolesSent = nil
        DispatchQueue.main.async { [weak self] in self?.sayGroundHoles() }
        systemAppearanceSent = nil
        DispatchQueue.main.async { [weak self] in self?.saySystemAppearance(); self?.sayTopGround() }
        // (Every visible host's window while several are: the same as the `hostedFrames` push, kept as said.)
        let frames = hostedFramesJSON
        if !visibleHosts.isEmpty { hostedFramesSent = frames }
        let hello = core.hello(windowId: id, singleSpace: options.singleSpace, takesIn: options.onDesktop, windowLook: !options.alwaysFullScreen, texts: [
            owner.browser, mode, state, windows, themes, apps, marginPage, paneMinimumsJSON, appMinimumsJSON, paneLoadingJSON,
            elsewherePicture, hostedFrameSent, frames, theme, panesUnopenedJSON,
        ])
        cleanSaid = []
        guard let theme, hello.hasSuffix("}") else { return hello }
        guard let clean = cleanTheme(theme) else { return wornSent == nil ? hello : String(hello.dropLast()) + wornJSON + "}" }
        cleanSaid = [theme]
        return String(hello.dropLast()) + #","clean":"# + clean + wornJSON + "}"
    }

    private static let toolbarAX = SafariChromeAX()
    private var toolInFlight = false
    private var toolHandoff: Int?
    private var sharing: PageShare? // (its menu, while it's open)

    // The click and the menu closing both normally raise the hosted page. A
    // native tool takes the keyboard itself. Cancel only pending hand-backs
    // from before this request, including one scheduled on Space return.
    func pageWillSendTool(_ payload: JSONObject) {
        guard !isPrivate, let hosted, pageState == .shown, let action = payload["action"] as? String else { return }
        // (Share's menu is Margin's own: the keys stay for it.)
        if action != "share" { guard let tool = SafariTool(action, id: payload["id"] as? String), tool != .extensions else { return } }
        pressGeneration &+= 1
        backLook += 1
        toolHandoff = pageWantsKeyboard ? hosted : nil
    }

    // Bind the request to the actual sender, the current item and its profile's focused Safari window,
    // including a split's secondary pane. Never copy a card thumbnail or send image bytes into theme DOM.
    private func pageTool(_ payload: JSONObject) async -> JSONObject {
        let unavailable: JSONObject = ["ok": true, "result": false]
        // (Another one of these under way: no error, that one goes on.)
        guard !toolInFlight else { return ["ok": true, "result": "busy"] }
        guard let session = (owner?.source as? LibraryWindowSource)?.session,
              let tab = int(payload["tabId"]), let item = session.item(ofTab: tab),
              let open = session.open[item], let profile = open.profile, let target = session.engine.target(ofWindow: session.engine.shownWindow ?? 0), target.id == open.host, target.copyWindow != nil,
              let action = payload["action"] as? String, let url = payload["url"] as? String,
              let address = URL(string: url), ["http", "https"].contains(address.scheme?.lowercased() ?? ""),
              let host = address.host, !host.isEmpty, let number = session.engine.shownWindow else { return unavailable }
        // (`now`: its window, another one while its browser's toolbar is there.)
        func current(_ now: Int? = nil) -> Bool {
            !isClosed && isShown && hosting && pageState == .shown && session.hostingWindow == id &&
            session.shown[id] == item && session.open[item] == open && session.engine.shown == open.host &&
            session.engine.shownWindow == now ?? number && session.library.address(ofItem: item) == url
        }
        guard current() else { return unavailable }
        toolInFlight = true
        defer { toolInFlight = false }
        if action == "share" {
            guard let box = PageShare.box(payload["at"]), !options.harness, !PrivateCalls.inTests else { return unavailable }
            let share = PageShare(address, title: String((payload["title"] as? String ?? "").prefix(300))) { [weak self] in
                guard let self else { return }
                sharing = nil
                if appActive() { keysBack("the share menu closed") } // (else what was picked is in front)
            }
            sharing = share
            activate("the share menu")
            share.show(under: box, of: webView)
            return ["ok": true, "result": true]
        }
        // (Its words are read from the same picture.)
        if action == "screenshot" || action == "text" {
            guard let window = target.itemPage == nil ? session.safariWindows[SafariKey(profile, open.host.safariRole)] : session.engine.copyWindow(of: number),
                  let tabId = session.safariTabs[item] else { return unavailable }
            let answer = await session.links.request(profile: profile, "hostPicture", [
                "windowId": window, "itemId": item, "tabId": tabId, "url": url, "screenshot": true
            ])
            guard answer.error == nil, let result = answer.result, result["screenshot"] as? Bool == true,
                  let data = result["data"] as? String, current(), session.safariTabs[item] == tabId,
                  let picture = Self.toolbarPicture(data), !PrivateCalls.inTests else { return unavailable }
            let pasteboard = NSPasteboard.general
            if action == "text" {
                guard let lines = await Task.detached(priority: .userInitiated, operation: { PageText.lines(in: picture.bytes) }).value else { return unavailable }
                guard !lines.isEmpty else { return ["ok": true, "result": "no text"] }
                pasteboard.clearContents()
                return ["ok": true, "result": pasteboard.setString(lines.joined(separator: "\n"), forType: .string)]
            }
            pasteboard.clearContents()
            return ["ok": true, "result": pasteboard.setData(picture.bytes, forType: NSPasteboard.PasteboardType(picture.type))]
        }
        guard let tool = SafariTool(action, id: payload["id"] as? String), !PrivateCalls.inTests else { return unavailable }
        if let its = target.itemPage { return ["ok": true, "result": await browserTool(tool, its.browser, profile, item, number, session) { current($0) }] }
        // (Safari's windows with no toolbar (SafariBare.swift): which extensions there are is read from its files, never from
        // the hidden toolbar: reading that by Accessibility made Safari save it hidden into the person's own settings, the real
        // Mac 2026-12-20 00:59:10.)
        let bare = owner?.safariBare == true
        if bare, tool == .extensions {
            let folder = SafariProfiles.safariFolder, server = profile == BrowserProfiles.defaultProfile ? SafariProfiles.defaultServerId : session.links.browserServerId("safari", profile) ?? ""
            let found = await Task.detached(priority: .userInitiated) {
                SafariExtensions.enabled(folder, profile: server, folders: AppCatalog.folders(home: FileManager.default.homeDirectoryForCurrentUser)) {
                    NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0)
                }
            }.value
            return ["ok": true, "result": found.map { $0.map { ["id": $0.id, "name": $0.name] } as Any } ?? "no toolbar"]
        }
        guard let pid = hostedPid(number), NSRunningApplication(processIdentifier: pid)?.bundleIdentifier == "com.apple.Safari" else { return unavailable }
        // (One with its toolbar in it: that's above the screen's edge with the title bar, and down for as long, `overToolbar`.)
        if tool.needsToolbar, tool != .extensions {
            let done = await session.engine.overToolbar(number) {
                guard current() else { return false }
                return await Self.toolbarAX.toolbar(pid: pid, window: number, host: host, tool: tool) != nil
            }
            if bare || done != nil { return ["ok": true, "result": done.map { $0 as Any } ?? "no toolbar"] }
        }
        guard let buttons = await Self.toolbarAX.toolbar(pid: pid, window: number, host: host, tool: tool), current() else { return unavailable }
        if tool == .extensions {
            return ["ok": true, "result": buttons.map { ["id": $0.id, "name": $0.name] }]
        }
        return ["ok": true, "result": true]
    }

    // A browser set to go on where it was puts the person's last windows into the first ordinary one made in a run, which would be
    // the page's, for its toolbar. Its own New Window before that: they come where they were, and are nothing of Margin's.
    // They come over the page, until its own window is made again in front of them: the screen is held still from before the
    // first (its token, to let go then; nil: not held), or an empty one was seen for a third of a second (Brave, 2026-12-27).
    private func lastWindows(_ its: PageBrowserTools, _ profile: String, _ pid: pid_t, _ number: Int, _ session: HostedSession) async -> Int? {
        guard await Task.detached(priority: .userInitiated, operation: { its.opensLast(copy: profile) }).value,
              let there = await session.links.request(profile: profile, "hostOrdinaryWindow", [:]).result?["there"] as? Bool, !there else { return nil }
        let held = session.engine.holdPick(most: 1.2)
        guard await its.newWindow(pid: pid, window: number) else {
            if let held { await session.engine.releasePick(held) }
            return nil
        }
        _ = await session.links.request(profile: profile, "hostOrdinaryWindow", ["waits": true])
        Diagnostics.note("\(profile): its last windows opened again, before a window with its toolbar")
        return held
    }

    // The same of a page of another browser's (PageBrowserTools). Which extensions there are is read from its profile's files; one
    // opens from the browser's toolbar, there for as long as its panel (`overBrowserToolbar`). A site's settings and the
    // extensions' page are the browser's own, in a window over the page: its copy opens Chrome's and Edge's (hosted.ts
    // `browserPage`).
    private func browserTool(_ tool: SafariTool, _ browser: String, _ profile: String, _ item: String, _ number: Int, _ session: HostedSession, _ current: @escaping (Int) -> Bool) async -> Any {
        guard let pid = hostedPid(number), let its = PageBrowsers.tools(browser) else { return false }
        func read() async -> [BrowserExtension]? { await Task.detached(priority: .userInitiated) { its.extensions(copy: profile, pid: pid) }.value }
        switch tool {
        case .extensions:
            return await read().map { $0.map { ["id": $0.id, "name": String($0.name.prefix(48))] } as Any } ?? "unread"
        case .button(let id):
            // (One turned off or taken out since: nothing. Not readable: the browser's own menu, to pick from.)
            let all = await read(), one = all?.first { $0.id == id }
            guard current(number), all == nil || one != nil else { return false }
            let held = await lastWindows(its, profile, pid, number, session)
            func letGo() async { if let held { await session.engine.releasePick(held) } }
            let done = !current(number) ? nil : await session.engine.overBrowserToolbar(number, waits: one?.waits ?? 1.2) { now in
                await letGo()
                guard current(now) else { return nil }
                return await its.press(one, of: all ?? [], pid: pid, window: now)
            }
            await letGo()
            return done ?? false
        case .permissions, .settings, .inspector, .console:
            if let done = await its.open(tool, pid: pid, window: number) { return done }
            let answer = await session.links.request(profile: profile, "hostBrowserPage", ["itemId": item, "page": tool == .settings ? "extensions" : "site"])
            return answer.error == nil && answer.result?["windowId"] != nil
        }
    }

    // A picture a copy sent, checked: a whole JPEG or PNG.
    static func toolbarPicture(_ text: String) -> (bytes: Data, type: String)? {
        guard text.utf8.count <= 16 * 1024 * 1024,
              let prefix = ["data:image/jpeg;base64,", "data:image/png;base64,"].first(where: { text.hasPrefix($0) }),
              let bytes = Data(base64Encoded: String(text.dropFirst(prefix.count))),
              let source = CGImageSourceCreateWithData(bytes as CFData, nil), CGImageSourceGetCount(source) == 1,
              CGImageSourceGetStatus(source) == .statusComplete,
              let type = CGImageSourceGetType(source) as String?, type == (prefix.contains("png") ? "public.png" : "public.jpeg") else { return nil }
        return (bytes, type)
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
        panel.overMargin()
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
        var payload = payload
        guard privately(type, &payload) else { return Self.notPrivately }
        if type == "theme.shareCSS" {
            let css = (payload["id"] as? String).flatMap { owner?.shareCSS($0) }
            return ["ok": true, "result": css ?? ""]
        }
        // (One of the themes people add, for the theme store to draw: ui/theme-store/drawing.ts.)
        if type == "theme.package" {
            return ["ok": true, "result": (payload["id"] as? String).flatMap { owner?.themePackage($0) } ?? ""]
        }
        if type == "workspace" { return ["ok": true, "result": await workspace.request(payload)] }
        if type == "downloads" { return ["ok": true, "result": await owner?.downloads.request(payload) ?? [:]] }
        if type == "folderPrivacy" { Workspace.openFolderPrivacy(); return ["ok": true, "result": true] }
        if type == "media" { return ["ok": true, "result": await workspace.media(payload)] }
        if type == "easel.picture" || type == "easel.export" { return try await easelFile(type, payload) }
        if type == "pageTool" { return await pageTool(payload) }
        // (Asked by the toolbar while a page of Safari's loads: ui/own-warnings.ts.)
        if type == "pageWarns" {
            guard let session = (owner?.source as? LibraryWindowSource)?.session, let tab = int(payload["tabId"]), let item = session.item(ofTab: tab),
                  let host = session.open[item]?.host, host.raw.hasPrefix("safari:"), !PrivateCalls.inTests else { return ["ok": true, "result": false] }
            return ["ok": true, "result": await session.engine.warns(host)]
        }
        if type == "extensionIcons" {
            // (Files read and drawn off the main thread; never in tests, which have no apps of their own.)
            guard !PrivateCalls.inTests, let ids = payload["ids"] as? [String] else { return ["ok": true, "result": JSONObject()] }
            let text = await Task.detached(priority: .userInitiated) {
                let found = SafariExtensionIcons.answer(ids, folders: AppCatalog.folders(home: FileManager.default.homeDirectoryForCurrentUser)) {
                    NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0)
                }
                return (try? JSONSerialization.data(withJSONObject: found)) ?? Data("{}".utf8)
            }.value
            return ["ok": true, "result": (try? JSONSerialization.jsonObject(with: text)) as? JSONObject ?? [:]]
        }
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

    func pageTheme(_ themeId: String) -> String? { owner?.theme(id, themeId) }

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
    // its momentum (2026-12-11: back-to-back swipes springing back).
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
    // (ui/behaviors/swipe.ts), a split's snap and Edit Theme Color's detents; a level's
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
    // Its theme's word on what Margin draws outside its page (OwnLook.swift): nil with none.
    private(set) var look: OwnLook?

    func pageSaid(_ op: String, _ body: JSONObject) {
        if op == "ready" {
            let size = (body["size"] as? [Any] ?? []).compactMap { num($0) }, ms = (body["ms"] as? [Any] ?? []).compactMap { int($0) }
            drewAt = size.count == 2 ? CGSize(width: size[0], height: size[1]) : nil
            if ms.count == 4, !isReady { Diagnostics.note("Margin's window \(id): its page drew first \(ms[0]) ms after its script began: its theme read in \(ms[1] - ms[0]) ms, laid out in \(ms[2] - ms[1]), \(drewAt == nil ? "no frame came" : "in a frame") \(ms[3] - ms[2]) ms later") }
        }
        if op == "ownLook" {
            look = OwnLook(body["look"])
            owner?.looked(self)
            return
        }
        if op == "topGround" {
            // (With the page's own frame: shown at once it was a frame or two ahead of it.)
            let look = DesktopLook.Band.Look(body)
            ThemeCover.afterPresentation(webView) { [weak self] in self?.band?.show(look) }
            return
        }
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
            if let own = owner?.own { own.whenThere { [weak self] in self?.showByItself() } } else { showByItself() }
            visibilityChanged("its page drawn")
            owner?.onReady?(self)
            tellProfiles()
            if opensPalette {
                // (A new window of ⌘N: nothing shown, its palette open on "+ New Tab", as ⌘T opens it.)
                opensPalette = false
                if case .page(let json) = MarginMenuAction.newTab.effect { push(json) }
                Diagnostics.note("Margin's window \(id): a new window: its palette open")
            }
            let wanted = onceDrawn
            onceDrawn = []
            for json in wanted { push(json) }
            let replies = repliesOnceDrawn
            repliesOnceDrawn = []
            for json in replies { push(json, kept: false) }
            if owner?.safariBare == true { sayBare() }
            if keysHeld != nil { push(keysHeldJSON) }
        case .layout(let taken, let panesChanged):
            guard taken else { return }
            if hosting, panesChanged, !pageResizing { owner?.onPanesMove?() }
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
        case .peekRect(let next, let radius, let above):
            if radius != cardRadius { cardRadius = radius; if cardHole != nil { fillCorners() } }
            cardAbove = above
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
            // (A page that says where macOS's own go: the base's while windowed, a press there isn't the panel's.)
            if had != controls { owner?.paneSceneChanged() }
        case .focus(_, let had):
            // (The core kept the field's word as it read the op: `pageWantsKeyboard` is it now.)
            if had != pageWantsKeyboard { owner?.paneSceneChanged(); owner?.onFieldKeys?() }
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
        case .counts(let spaces, let items, let toolbar):
            toolbarShown = toolbar
            guard rowCounts?.spaces != spaces || rowCounts?.items != items else { return }
            rowCounts = (spaces, items)
            owner?.onCounts?(self)
        case .want(let over):
            // (Another want: where the pointer is, said at once, though it lies still.)
            lookAtPointer()
            watchPointer()
            guard over != openOver else { return }
            openOver = over
            if letIn != nil { keepFront() }
        case .none:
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
        case .ask("window.close", _): DispatchQueue.main.async { [weak self] in self?.closeByPerson() } // (the theme's button, the command bar's Close Window)
        case .ask("window.minimize", _): DispatchQueue.main.async { [weak self] in self?.minimize() }
        case .ask(let name, let arg):
            ask(name, arg)
        case .log(let warn, let text):
            // (A private one's words could have an address in them.)
            let line = "Margin's window \(id): \(isPrivate ? "its page said something" : text)"
            if warn { Diagnostics.warn(line) } else { Diagnostics.note(line) }
        case .drawn:
            // (Kept by the core: a switch's freeze reads it, HostEngine `layoutDrawn`.)
            if let mark = revealMark, mark > 0, core.drawnThrough(mark) { StartTrace.mark("its page says that frame is drawn") }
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
        decisionHandler(OverlaySchemeHandler.isPage(action) ? .allow : .cancel)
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
        // (What it had open went with it: the keys are the page's again, and the next one says so of its own fields.)
        if pageWantsKeyboard { Data(#"{"on":false}"#.utf8).withUnsafeBytes { said("focus", $0.bindMemory(to: UInt8.self)) } }
        isReady = false
        hasTabSelection = false
        asked = false
        drewAt = nil
        (stateSent, stateWaits) = (nil, false)
        revealMark = nil
        sidebarResizing(false)
        recordsKeys(false)
        pages.ready { [weak self] in self?.loadPage() }
    }
    // Its page asked to load (Margin's scheme), and when (the uptime's seconds: OverlayPages `pageStopped`).
    private var loadAsked = 0.0
    private let loadedAhead: Double? // (OverlayPages `loadsAhead`)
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
    var buttonsOf: ((Int) -> pid_t?)? // the windows whose buttons are painted out (HostEngine `buttonsPid`)
    var hungOver: (() -> HostHung?)? // what hangs from a page's window over that bar, on screen (Safari's popover)
    var shutToolbar: (() -> Void)? // a press in Margin beside it: closed, and Safari's toolbar out
    var pageFramed: ((Int) -> CGFloat?)? // a page in a frame of its browser's
    var titleInView: ((Int) -> CGFloat?)? // a page's window whose title bar lies over the page: how tall it is
    var staysPut: ((Int) -> (pid: pid_t, app: String, asked: CGRect?, sizes: Bool, asks: Bool, page: Bool)?)? // a hosted window (HostEngine `staysPut`)
    var windowSizesItself: ((Int) -> Bool)? // its app is sizing it right now (HostEngine `sizesItself`)
    var windowKeepsSize: ((Int) -> Bool)? // it keeps a size of its own, in the middle of its page (HostEngine `keepsSize`)
    var hostedBounds: ((Int) -> CGRect?)?
    struct Options {
        var onDesktop = false // ordinary windows on Margin's own Desktop (OwnDesktop.swift, DesktopLook.swift)
        var singleSpace = false
        var harness = false
        var installsMenu = true
        var alwaysFullScreen = true // (2026-11-15) every Margin window full screen, never leaving it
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
        pipMade = true
        p.homeScreen = { [weak self] in (self?.front ?? self?.controllers.first)?.window.screen }
        p.look = (front ?? controllers.first)?.look
        return p
    }()
    private var pipMade = false
    /// A window's page said what its theme draws Margin's own windows in: picture in picture's now, and Ask's beside it.
    func looked(_ controller: MarginWindowController) {
        if pipMade, controller === front ?? controllers.first { pip.look = controller.look }
    }
    /// Margin asks macOS to be the app in front. With ⌘ held (⌘O or ⌘↩ in a small window) that looks like macOS's own ⌘` for a
    /// moment: `askedLately`, no turn.
    func asksFront() { askedFront = CGEventSource.flagsState(.combinedSessionState).contains(.maskCommand) ? ProcessInfo.processInfo.systemUptime : -.infinity }
    private var askedFront = -Double.infinity
    var askedLately: Bool { ProcessInfo.processInfo.systemUptime - askedFront < MarginWindowController.Activations.arrives }
    // The theme package a window draws (JSON; its id and the theme of the space it shows given: the source's
    // `spaceTheme`, nil: none of its own), nil for Arcadia; the imported themes' index (JSON).
    var theme: (Int, String?) -> String? = { _, _ in nil }
    // The name that package is worn under (the space's theme given), where it isn't its own: a theme made here.
    var themeWorn: (String?) -> String? = { _ in nil }
    var themes: () -> String = { "[]" }
    var shareCSS: (String) -> String? = { _ in nil }
    var themePackage: (String) -> String? = { _ in nil }
    var cleanTheme: (String) -> String? = { _ in nil } // (a package `theme` gives, one of Margin's own: BuiltinThemes `clean`)
    // The profiles' names (JSON: `{ names: { browser: { id: name } }, fallback: { browser: id } }`; "null": none known),
    // for a space's tooltip (M2.10: its profile's chip; ui/view-model.ts): told to each page as it's drawn and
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
    var onEnteredFullScreen: ((MarginWindowController) -> Void)? // in full screen (again)
    var onPagePress: ((MarginWindowController, CGPoint) -> Void)? // a press in its page area around a window-mode host's window
    var onCaughtPress: ((MarginWindowController, CGPoint) -> Void)? // a card open: a press on the page area around its content (docs/PEEK-SPLIT.md §2)
    var onCardRect: ((MarginWindowController) -> Void)? // its page's <m-preview-page> moved, came or went (`cardRect`)
    var onPanesMove: (() -> Void)? // ...before Margin's page area shows it
    var onPanes: ((MarginWindowController) -> Void)? // a split's panes laid out again by its page (docs/PEEK-SPLIT.md §4)
    // A window closing while it hosts: what it shows parked, then the closure called (it closes then).
    var onClosing: ((MarginWindowController, @escaping () -> Void) -> Void)?
    // A private window closing: its pages closed first (`true`: all gone, else one stays). False: it has none.
    var onClosesPages: ((MarginWindowController, @escaping (Bool) -> Void) -> Bool)?
    var onRecordsKeys: (() -> Void)? // a window's Settings began to record a shortcut, or stopped (`recordingKeys`)
    var askOn: (() -> Bool)? // Ask's switch: its panel opens over anything, and over nothing too
    var onClosed: ((Int, Bool) -> Void)? // a window closed (its id; true: as Margin quits, closeAll): gone from `controllers`
    // The keys back to the hosted app shown (a field of Margin's let go of them, a press in Margin's UI ended, a menu
    // item of Margin's ran): that app activated again, which it already is (it never stopped being the active app).
    var onFieldClosed: ((MarginWindowController) -> Void)?
    var onFieldKeys: (() -> Void)? // a field of Margin's takes the keys, or lets go of them
    var onOpen: ((MarginWindowController) -> Void)? // a window made, before its page loads (the session: the item it showed last)
    var onSidebarResizing: ((MarginWindowController, Bool, Bool, CGSize?) -> Void)? // a change of its sidebar's width (or a split's divider: true) began (a drag), or is over; the size its follow keeps, if any
    var pressedBeside: (() -> Void)? // a press anywhere, with more than one display
    var onCounts: ((MarginWindowController) -> Void)? // its sidebar's spaces or numbered rows changed in number (its rowCounts)
    var browser = "safari" // the engine hosted pages are in (Settings offers its features)
    // The quick windows' bars (QuickBar.swift): the core's pushes for them from any window go there.
    private(set) lazy var quickBars = QuickBars(pages: pages, harness: options.harness)
    // The person's downloads folder and what's coming into it (Downloads.swift): one for every window. (A harness's: its
    // own answers and no folder.)
    private(set) lazy var downloads: Downloads = {
        var o = Downloads.Options()
        if options.harness { o.defaults = UserDefaults(suiteName: "margin-tests-downloads") ?? .standard; o.standard = nil }
        let d = Downloads(options: o)
        d.tell = { [weak self] message in if let json = jsonString(message) { self?.tell(json) } }
        return d
    }()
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
    // On the Desktop: the Dock and the menu bar, and whether another app is in front; the windows Margin holds.
    private(set) var desktop: DesktopLook?
    var own: OwnDesktop? { didSet { // its own Desktops, one for each window
        names()
        own?.near = { [weak self] in self?.desktop?.enter() }
        own?.changed = { [weak self] in self?.names(); self?.floats() }
        own?.windows = { [weak self] in self?.ownWindows() ?? [:] }
        own?.taken = { [weak self] n in
            guard let self, let own else { return }
            for c in controllers where c.desk == n { c.desk = own.at }
            if let front { onKey?(front.id) } // (two of them on that one now: the session has it so)
        }
    } }
    var several: Bool { (own?.all.count ?? 0) > 1 }
    // Margin as an ordinary window in the middle of the person's Desktop, the Dock and the menu bar left as they are: as long as macOS
    // doesn't let it place windows. It can't have a Desktop of its own before that, nor show an app, and its first steps lay over
    // everything the person had there (2027-01-01). Looked at again till it's allowed: then it's over the whole display, on its own.
    private(set) var asWindow = false
    var mayPlace: () -> Bool = { SafariAX.trusted }
    var stepsUp: () -> Bool = { false } // the first steps are still gone through: nothing moves meanwhile, until an app is to be shown
    var allowed: () -> Void = {} // (Shell `entersWhole`)
    private func startsAsWindow() {
        let was = asWindow
        asWindow = desktop != nil && !options.harness && !mayPlace()
        if asWindow, !was {
            Diagnostics.note("Margin as an ordinary window: macOS doesn't let it place windows yet")
            looksWhetherAllowed()
        }
    }
    private func looksWhetherAllowed() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            guard let self, asWindow, !quitting else { return }
            if !hidden, mayPlace(), !stepsUp() || controllers.contains(where: \.hosting) { allowed() }
            looksWhetherAllowed()
        }
    }
    func fillsDisplay() {
        guard asWindow else { return }
        asWindow = false
        Diagnostics.note("Margin over the whole display from here on")
        for c in controllers { c.fillsDisplay() }
    }
    // The menu bar out of sight on each Desktop a window of Margin's fills to the top, and there again on any other.
    var spaceOf: (_ window: Int) -> UInt64? = { _ in nil }
    func hidesBars(slowly: Bool = false) {
        guard let desktop, !options.harness else { return }
        let was = desktop.menuBar.much.isEmpty
        desktop.menuBar.only(Set(quitting ? [] : controllers.compactMap(\.barSpace)), slowly: slowly)
        if desktop.menuBar.much.isEmpty != was { paneSceneChanged() }
    }
    var spaceShown: () -> Void = {} // (HostEngine `spaceShown`)
    var clearsDesktop: (_ n: Int, _ next: Int) -> Void = { _, _ in } // (HostEngine `clears`)
    // Which of Margin's own windows go on which: each one's, and round the one in use what stops macOS's ⌘`.
    private func ownWindows() -> [Int: [Int]] {
        var all: [Int: [Int]] = [:]
        for c in controllers { all[c.desk, default: []] += c.ownWindows.filter(\.isVisible).map(\.windowNumber) }
        if let own { all[own.at, default: []] += stops.map(\.windowNumber) }
        return all
    }
    // Before they're ordered: on the Desktop in use. (As the one they were on was taken away macOS put them on the person's, and went
    // there for them: a window closed ended there, 2026-12-30.)
    fileprivate func placesStops() { own?.places(stops.map(\.windowNumber)) }
    private func floats() {
        guard let desktop else { return }
        for c in controllers { c.floats(shown: several ? own?.isShown(c.desk) == true : desktop.here, small: desktop.small()) }
    }
    // Each one's name in Mission Control. What Margin does as that opens and closes is told by the first alone.
    private var ownNames: [DesktopName] = []
    private var ownName: DesktopName? { ownNames.first }
    private func names() {
        guard let own else { ownNames.forEach { $0.goes() }; return ownNames = [] }
        let wanted = own.all.isEmpty ? [own.at] : own.all.keys.sorted()
        for gone in ownNames where !wanted.contains(gone.n) { gone.goes() }
        ownNames = wanted.map { n in ownNames.first { $0.n == n } ?? DesktopName(OwnDesktop.One(own: own, n: n)) }
        for (i, name) in ownNames.enumerated() { tells(name, i == 0) }
        hearsRow()
    }
    private func tells(_ name: DesktopName, _ first: Bool) {
        name.letGo = { [weak self, n = name.n] in self?.desktopGoes(n, to: $0) }
        guard first else {
            (name.overview, name.closed, name.arrives, name.gaveUp, name.alone, name.opened, name.inSight) = ({ _ in }, {}, {}, {}, { _ in }, { _ in }, {})
            return
        }
        name.overview = { [weak self] in self?.overview = $0 }
        name.closed = { [weak self] in self?.placed() }
        name.arrives = { [weak self] in for c in self?.controllers ?? [] { c.clears(true) } }
        name.inSight = { [weak self] in self?.desktop?.menuBar.saysAgain() }
        name.gaveUp = { [weak self] in
            guard let self, !overview else { return }
            if ownName?.isAlone != true { for c in controllers { c.clears(false) } }
            goesOn()
        }
        name.alone = { [weak self] on in
            guard let self, !overview, on || !isLanding else { return }
            for c in controllers { c.clears(on) }
        }
    }
    // One of Margin's Desktops let go over another display in Mission Control: its window fills that one then.
    private func desktopGoes(_ n: Int, to screen: CGDirectDisplayID) {
        guard let own, !hidden, !quitting else { return }
        Diagnostics.note("own Desktop: let go over display \(screen) in Mission Control")
        own.moves(n, to: screen) { [weak self] in
            let t0 = ProcessInfo.processInfo.systemUptime
            func fills() {
                guard let self, !hidden, !quitting else { return own.uncover() }
                // (Mission Control's end is still to be told.)
                guard !isHeld || ProcessInfo.processInfo.systemUptime - t0 > 1 else { return DispatchQueue.main.asyncAfter(deadline: .now() + 0.016) { fills() } }
                spaceIsNew()
                opensUnder(own)
            }
            fills()
        }
    }
    // The fingers' swipe into Mission Control, whichever of the two is there first.
    func hearsRow() {
        guard let tap = desktop?.swipe else { return }
        guard let first = ownName else { return tap.hears(upright: nil) }
        for name in ownNames { name.fingers = tap.fingers }
        func all(_ does: @escaping @MainActor (DesktopName) -> Void) -> @Sendable () -> Void {
            { [weak self] in DispatchQueue.main.async { MainActor.assumeIsolated { for name in self?.ownNames ?? [] { does(name) } } } }
        }
        let picks = all { $0.grabs(); $0.picks() }
        first.opened = { [weak tap] foot in tap?.hearsPresses(above: foot, picks) }
        let along = ownNames.map(\.along)
        tap.hears(upright: all { $0.swiped() }, keys: DesktopKey.rowNow(), pressed: all { $0.pressed() }, aside: { for a in along { a.pressed() } },
                  slides: { step, far, speed, begins in for a in along { a.fingers(step, far, speed: speed, begins: begins) } })
    }
    // Mission Control is open. (Closed by going to Margin's Desktop, macOS takes its picture of that right away: filled no more.)
    private(set) var overview = false { didSet {
        guard overview != oldValue else { return }
        lands(!overview)
        // (Till all have landed: as it closes macOS fades the base and the plates in again where they belong, over the windows still on their
        // way there, and those got a dark part each.)
        // (Once it's at rest: they're the size of the display, and drawn anew as the row came down macOS dropped a frame of that.)
        if overview { DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) { [weak self] in if let self, overview { for c in controllers { c.clears(true) } } } }
        for c in controllers { c.fillPanes(fade: overview ? 0.15 : 0); c.own() }
        paneSceneChanged()
        guard !overview else { return }
        desktop?.menuBar.saysAgain()
        // (A frame's work and more, just as the row sets off with Margin's name on it: under the filled panes it can wait.)
        guard isHere else { return goesOn() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in if let self, !overview { goesOn() } }
    } }
    // Nothing of Margin's moves while it is: a window ordered again, the Dock hidden, an app hidden or shown, each made macOS lay all
    // the windows in it out anew, and they jumped, three and four times as Margin's Desktop was swiped to in there (2026-12-24). What
    // came meanwhile (`misses`) is seen to as it closes, as it all is by then. (Not under Margin's own cover: `OwnDesktop` opens it itself.)
    private var isHere: Bool { (own?.there == true ? own?.isShown : desktop?.here) != false }
    // Closed on Margin's Desktop: its windows are still on their way back, each at its own pace, for a third of a second. The panes
    // stay filled till the last is in its place, a second at most. (Let go at once, the picture of the Desktop was in them, then
    // another colour, then the app; 2026-12-24.) Or gone to from another one by its picture or its name in the row: that grows to the
    // display, 0.4 s, and nothing that softens what's behind it is drawn in there: the apps' own buttons were seen (`grows`).
    private(set) var isLanding = false
    var landed: () -> Bool = { true } // (HostEngine `landed`)
    var hasLanded: () -> Void = {} // (HostEngine `look`)
    private var landings = 0
    private func lands(_ on: Bool) {
        landings += 1
        isLanding = on
        guard on else { return }
        let mine = landings, t0 = ProcessInfo.processInfo.systemUptime
        let others = ownNames.filter { !$0.wasShown }.map(\.n)
        var well = 0
        func look() {
            guard mine == landings else { return }
            let been = ProcessInfo.processInfo.systemUptime - t0, grows = others.contains { several ? own?.isShown($0) == true : true }
            well = isHere && (!grows || been > 0.5) && landed() ? well + 1 : 0
            guard well > 1 || been > 1 else { return DispatchQueue.main.asyncAfter(deadline: .now() + 0.016) { look() } }
            isLanding = false
            for c in controllers { c.clears(false); c.fillPanes(fade: well > 1 ? 0.1 : 0) }
            hasLanded()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { look() } // (`goesOn` first)
    }
    // (From the fingers' first step, before its row is there: Margin's Desktop just swiped to, what's done as it comes in fell into that.)
    var isHeld: Bool { (overview || ownNames.contains(where: \.opens)) && own?.isAtWork != true }
    private var missed = false, active = false // (`active`: Margin was made the active app)
    func misses() { missed = true }
    var overviewOver: () -> Void = {} // (HostEngine `overviewOver`)
    private func goesOn() {
        guard missed else { return }
        missed = false
        let app = NSWorkspace.shared.frontmostApplication
        spaceIsNew()
        frontIsNew(app)
        for c in controllers { c.settle() }
        if active, NSApp.isActive { for c in controllers { c.appBecameActive() } }
        active = false
        overviewOver()
    }
    var heldWindows: () -> [Int] = { [] }
    var secondWindows: () -> Set<Int> = { [] } // the shown apps' other windows (HostEngine `seconds`)
    var smallWindows: () -> Set<Int> = { [] } // and those too small to be one (HostEngine `small`)
    var standsWith: (Int) -> Void = { _ in } // a window of theirs nothing can go behind but theirs too
    var isDragged: () -> Bool = { false } // the sidebar's edge or a split's divider is just now (HostEngine `following`)
    private var lastKey: MarginWindowController?
    private var nextId = 1
    private let pointer = PointerWatch()
    // Keep real desktop/activation events out of simulated Space changes.
    let workspaceEvents: NotificationCenter
    let menuTarget = MarginMenuTarget()
    private(set) lazy var menu: NSMenu = MarginMenu.build(target: menuTarget, fullScreenItem: !options.alwaysFullScreen && !options.onDesktop)
    var windowTitle: (MarginWindowController) -> String? = { _ in nil }
    var menuFacts: (MarginWindowController?) -> MarginMenuFacts = { _ in MarginMenuFacts() } // (nil: with no window open)
    func showAsk(_ on: Bool) {
        MarginMenu.item(.ask, in: menu)?.isHidden = !on
    }

    func setMenuKeys(_ bindings: [Combo: AppCommand], settings: Bool = true) {
        if bindings != menuTarget.keys || settings != menuTarget.settingsKey { MarginMenu.setKeys(bindings, settings: settings, in: menu, target: menuTarget) }
    }
    // The window the menus are for: the one in front, none on its way out.
    private var menuWindow: MarginWindowController? { front.flatMap { $0.closeHeld ? controllers.last { !$0.closeHeld } : $0 } }
    // Margin's About window, over Margin's own.
    private weak var aboutWindow: NSWindow?
    func showAbout() {
        guard !options.harness else { return }
        let there = NSApp.windows
        NSApp.orderFrontStandardAboutPanel(nil)
        aboutWindow = NSApp.windows.first { w in !there.contains { $0 === w } } ?? aboutWindow
        aboutWindow?.overMargin()
        aboutWindow?.makeKeyAndOrderFront(nil)
    }

    init(pages: OverlayPages, source: MarginWindowSource, options: Options = Options()) {
        self.pages = pages
        self.source = source
        self.options = options
        workspaceEvents = options.harness ? NotificationCenter() : NSWorkspace.shared.notificationCenter
        if options.onDesktop, !options.harness { desktop = DesktopLook() }
        source.onChange = { [weak self] in self?.sourceChanged() }
        menuTarget.handle = { [weak self] action in self?.perform(action) }
        menuTarget.enabled = { [weak self] action in
            guard action != .newWindow, action != .about, action != .settings else { return true }
            guard let self else { return false }
            guard let front = self.menuWindow else { return MarginMenuAction.opensWindow.contains(action) && self.menuFacts(nil).can(action) }
            if action == .ask { return self.askOn?() == true }
            return action == .closeTab && front.hasTabSelection || self.menuFacts(front).can(action)
        }
        menuTarget.facts = { [weak self] in self.map { $0.menuFacts($0.menuWindow) } ?? MarginMenuFacts() }
        menuTarget.edits = { [weak self] in self?.editGoes($0) ?? .own }
        menuTarget.goes = { [weak self] n in
            guard let self, !holdsMenu() else { return }
            if controllers.allSatisfy(\.closeHeld) { return opensFor { $0.goOnceDrawn(space: n) } }
            front?.push(#"{"type":"command","name":"space-index","index":\#(n)}"#)
            front?.menuItemRan()
        }
        pointer.onMove = { [weak self] at, held in
            guard self?.isHeld != true else { return } // (over Mission Control's row and pictures, not Margin's own)
            for c in self?.controllers ?? [] { c.pointerMoved(at, buttonsDown: held) }
            self?.paneHover.moved(at, held: held)
            // (Without separate Spaces only the main display has a menu bar: none to be had at another one's top.)
            if let desktop = self?.desktop, desktop.on, let s = self?.front?.window.screen, NSScreen.screensHaveSeparateSpaces || s == NSScreen.screens.first {
                desktop.pointer(at, in: ScreenGeometry.appKitRect(s.frame), band: DesktopLook.top(of: s), bar: DesktopLook.hides(on: s))
            }
            if let desktop = self?.desktop, desktop.on {
                let its = !desktop.here ? nil : self?.controllers.lazy.filter { $0.window.isVisible }.compactMap { $0.window.screen }.map { ScreenGeometry.appKitRect($0.frame) }.first { $0.contains(at) }
                desktop.edge.moved(at, in: its)
            }
        }
        if !options.harness { startKeyRelay(); startWheelPhases(); startPointers() }
        pointer.onPress = { [weak self] at, number in if self?.isHeld == true { return }; if NSScreen.screens.count > 1 { self?.pressedBeside?() }; for c in self?.controllers ?? [] { c.pressed(at, number: number) } }
        // Margin activated (its Dock icon, ⌘-Tab): each window in front of what it hosts (the `order` mechanism orders
        // it there again), and one still not in full screen, its toggle ignored while Margin wasn't active, asked again.
        activeObserver = NotificationCenter.default.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, !self.quickBars.typing else { return } // (a quick window's menu typed in: where the person is)
                if self.isHeld {
                    self.active = true
                    for c in self.controllers { c.clears(true) }
                    return self.misses()
                }
                for c in self.controllers { c.keepFront(); c.appBecameActive() }
            }
        }
        resigningObserver = NotificationCenter.default.addObserver(forName: NSApplication.didResignActiveNotification, object: nil, queue: nil) { [weak self] _ in
            MainActor.assumeIsolated { for c in self?.controllers ?? [] { c.appResignedActive() }; self?.forgetsKeys() }
        }
        activatingObserver = NotificationCenter.default.addObserver(forName: NSApplication.willBecomeActiveNotification, object: nil, queue: nil) { [weak self] _ in
            MainActor.assumeIsolated {
                if self?.isHeld == true { for c in self?.controllers ?? [] { c.clears(true) } }
                for c in self?.controllers ?? [] { c.turnBegins() }
            }
        }
        if desktop != nil {
            hideObservers = [(NSApplication.willHideNotification, true), (NSApplication.didUnhideNotification, false)].map { name, on in
                NotificationCenter.default.addObserver(forName: name, object: nil, queue: nil) { [weak self] _ in MainActor.assumeIsolated { self?.hides(on) } }
            }
        }
        // The displays changed (a monitor connected or gone, the lid closed, another resolution): each window laid out for
        // its display again (`displayChanged`).
        screenObserver = NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { for c in self?.controllers ?? [] { c.displayChanged("the displays changed") }; for c in self?.controllers ?? [] { c.settle() }; self?.displaysChanged() }
        }
        screens = NSScreen.screens.map(\.frame)
        // The system's light or dark changed: each page told (`saySystemAppearance`; Margin never sets its own app's).
        appearanceWatch = NSApplication.shared.observe(\.effectiveAppearance, options: []) { [weak self] _, _ in
            DispatchQueue.main.async { MainActor.assumeIsolated { for c in self?.controllers ?? [] { c.saySystemAppearance() } } }
        }
        // (Margin's menus open, any of them: the keys stay Margin's while one is.)
        menuObservers = [
            NotificationCenter.default.addObserver(forName: NSMenu.didBeginTrackingNotification, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.menusTracking += 1 } },
            NotificationCenter.default.addObserver(forName: NSMenu.didEndTrackingNotification, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { if let s = self { s.menusTracking = max(0, s.menusTracking - 1); s.menuEnded = ProcessInfo.processInfo.systemUptime } } },
        ]
        // Another Space current, or another app in front (a hosted app activated: its window may have come over
        // Margin's at the same level): in front of it again (a window not on the current Space: nothing, `keepFront`).
        let workspace = workspaceEvents
        frontObservers = [
            workspace.addObserver(forName: NSWorkspace.activeSpaceDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.spaceIsNew() }
            },
            workspace.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { [weak self] note in
                let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
                MainActor.assumeIsolated { self?.frontIsNew(app) }
            },
            workspace.addObserver(forName: NSWorkspace.willLaunchApplicationNotification, object: nil, queue: .main) { [weak self] note in
                let pid = (note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication)?.processIdentifier
                MainActor.assumeIsolated { if let pid { self?.onAppStarts?(pid) } }
            },
            // (Show All: an app's windows come back right under the front app's, over Margin's base, seen through its panel. The
            // base right under what's shown again, or in front of them with nothing shown. Some come after macOS says so.)
            workspace.addObserver(forName: NSWorkspace.didUnhideApplicationNotification, object: nil, queue: .main) { [weak self] _ in
                for wait in [0, 0.08, 0.25] {
                    DispatchQueue.main.asyncAfter(deadline: .now() + wait) { MainActor.assumeIsolated {
                        guard let self, let desktop = self.desktop, !self.hidden, !desktop.away, desktop.here else { return }
                        for c in self.controllers where c.window.isVisible && c.isSeen {
                            if c.hosted == nil, self.over(c) == nil, desktop.marginFront() { c.window.order(.above, relativeTo: 0) }
                            c.settle()
                        }
                    } }
                }
            },
        ]
    }

    private func spaceIsNew() {
        guard !isHeld else { own?.spaceChanged(still: true); return misses() }
        own?.spaceChanged()
        deskInUse()
        for c in controllers { c.spaceChanged(); c.keepFront() }
        placed()
        if several { spaceShown() }
        if hidden, ProcessInfo.processInfo.systemUptime < homeBy, own?.isShown == true { homeBy = 0; goesHome() }
        paneSceneChanged()
    }
    private func frontIsNew(_ app: NSRunningApplication?) {
        let pid = app?.processIdentifier
        if pid != ProcessInfo.processInfo.processIdentifier { before = pid }
        guard !isHeld else { return misses() }
        desktop?.front(app)
        for c in controllers {
            c.keepFront()
            c.tryFullScreen("an app activated")
        }
        onFrontApp?(pid)
    }

    private var activeObserver: NSObjectProtocol?
    private var activatingObserver: NSObjectProtocol?
    private var resigningObserver: NSObjectProtocol?
    private var screenObserver: NSObjectProtocol?
    private var appearanceWatch: NSKeyValueObservation?
    private var menuObservers: [NSObjectProtocol] = []
    private var hideObservers: [NSObjectProtocol] = []
    private(set) var menusTracking = 0
    private var menuEnded = -1.0
    var menuOpenLately: Bool { menusTracking > 0 || ProcessInfo.processInfo.systemUptime - menuEnded < 0.3 }
    private var frontObservers: [NSObjectProtocol] = []
    deinit {
        for o in menuObservers + hideObservers { NotificationCenter.default.removeObserver(o) }
        if let keyRelay { NSEvent.removeMonitor(keyRelay) }
        if let wheelPhases { NSEvent.removeMonitor(wheelPhases) }
        if let pointers { NSEvent.removeMonitor(pointers) }
        if let activeObserver { NotificationCenter.default.removeObserver(activeObserver) }
        if let activatingObserver { NotificationCenter.default.removeObserver(activatingObserver) }
        if let resigningObserver { NotificationCenter.default.removeObserver(resigningObserver) }
        if let screenObserver { NotificationCenter.default.removeObserver(screenObserver) }
        if let quitObserver { NotificationCenter.default.removeObserver(quitObserver) }
        paneTap?.stop()
        for o in frontObservers { workspaceEvents.removeObserver(o) }
    }

    // (Only the displays themselves: macOS says it for the Dock's strip too, as Margin has it given up on the way to its Desktop.)
    private var screens: [CGRect] = []
    private func displaysChanged() {
        let now = NSScreen.screens.map(\.frame)
        guard now != screens else { return }
        screens = now
        desktop?.displaysChanged()
        placed()
        // (A display's Desktops come back to it a moment after it does.)
        for wait in [1.0, 3] { DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in for c in self?.controllers ?? [] { c.staysOnDisplay() }; self?.desktop?.displaysChanged() } }
    }
    // Where Margin's Desktop is by now, and whether it's the one shown: after any change of Space, of the displays, as
    // Mission Control closes (one taken away there that isn't shown changes no Space), and as a window of Margin's is seen
    // with its Desktop gone.
    fileprivate func placed() {
        guard desktop != nil, !quitting else { return }
        own?.spaceChanged(still: isHeld)
        guard !isHeld else { return misses() }
        desktop?.onSpace(own?.arriving == true || !hidden && controllers.contains(where: \.isSeen))
    }

    // ---- hidden, and shown again ----

    // Margin made the active app by the person: the one before it is still there. (Quit or hidden, macOS picks another by
    // itself, and that's no reason to go to Margin's Desktop.)
    private var before: pid_t?
    var picked: Bool { !hidden && !NSApp.isHidden && before.map { NSRunningApplication(processIdentifier: $0).map { !$0.isTerminated && !$0.isHidden } ?? false } ?? true }
    // On the way to it: the Dock gives up its strip there as the slide begins. Where macOS doesn't go by itself (the person
    // has that off): asked for.
    func comesUp(to c: MarginWindowController? = nil) {
        if let c { own?.uses(c.desk) }
        guard let own, own.there, !own.isShown(own.at) else { return }
        comesBy = ProcessInfo.processInfo.systemUptime + 1.5
        desktop?.onSpace(true)
        own.comesUp({ [weak self] in self?.goesThere == true }, over: { [weak self] in self?.whereShown() })
    }
    // Another Desktop of Margin's is shown: its window is the one in use.
    private func deskInUse() {
        guard let own, several, own.isShown(own.at), front?.desk != own.at, let c = lastUsed(controllers.filter { $0.desk == own.at && !$0.closeHeld }) else { return }
        uses(c)
        floats()
    }
    // Not on the Desktop in use, or being left for another: Margin made the active app is none of its business.
    func isAside(_ c: MarginWindowController) -> Bool { several && own?.at != c.desk }
    // The window whose panel had AppKit's keys last. AppKit gives them back to it as Margin is made the active app again, asking
    // nothing, and orders it in front, so macOS went to that one's Desktop: to the empty window left before, not to the one in use
    // (2026-12-30). AppKit forgets it by another that is made key and goes, while Margin isn't the active app: nobody's keys move.
    // (That one on every Desktop: on the one left, macOS went there for it. Not as one is on its way: once it's there.)
    fileprivate(set) var keyed: Int?
    private lazy var forgetter: TurnStop = {
        let w = TurnStop {}
        w.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenAuxiliary]
        w.setFrame(NSRect(x: -20000, y: -20000, width: 1, height: 1), display: false)
        return w
    }()
    nonisolated static func forgetsKeys(active: Bool, aside: Bool, harness: Bool) -> Bool { !active && aside && !harness }
    private func forgetsKeys() {
        guard own?.arriving != true, let id = keyed, let c = controllers.first(where: { $0.id == id }), Self.forgetsKeys(active: NSApp.isActive, aside: isAside(c), harness: options.harness) else { return }
        keyed = nil
        forgetter.orderFront(nil)
        forgetter.makeKey()
        forgetter.orderOut(nil)
        Diagnostics.note("Margin's window \(id): not the one in use any more: AppKit has no window to give the keys back to")
    }
    private func lastUsed(_ all: [MarginWindowController]) -> MarginWindowController? { all.max { usedAt[$0.id] ?? 0 < usedAt[$1.id] ?? 0 } }
    // A window on another of Margin's Desktops than the one shown: the person goes there, as macOS goes to any app's window, and
    // it's in use as that one is there (`deskInUse`). False: it's here, or they're on none of Margin's.
    private func goes(to c: MarginWindowController) -> Bool {
        guard let own, several, !hidden, !quitting, own.isShown, own.all[c.desk] != nil, !own.isShown(c.desk) else { return false }
        guard !own.isAtWork else { return true } // (on its way to one of them itself)
        Diagnostics.note("Margin's window \(c.id): to its Desktop")
        comesUp(to: c)
        if !takeFront(c.panel.windowNumber) { NSApp.activate() }
        c.panel.makeKeyAndOrderFront(nil)
        return true
    }
    private var comesBy = 0.0
    // A link from another app makes Margin the active one some 30 ms before it's handed over (27.3): till then, or till it's sure
    // that none comes, nothing goes to Margin's Desktop for that.
    private var unlessOne: (() -> Void)?
    func unlessLink(_ then: @escaping () -> Void) {
        let first = unlessOne == nil
        unlessOne = then
        if first { DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in let then = self?.unlessOne; self?.unlessOne = nil; then?() } }
    }
    // Whether a window's Desktop is one that's shown (nil: not known).
    var isShown: (Int) -> Bool? = { _ in nil }
    // Where the person is, for a link handed over just now. `margin`: on a display Margin is seen on. (All of it is Margin's, a
    // window of another app over it or not.) `own`: Margin's window has to come for it, none there, hidden or on its way.
    // `elsewhere`: anywhere else.
    enum Place { case margin, own, elsewhere }
    func linkCame() -> Place {
        unlessOne = nil
        guard !controllers.isEmpty, !hidden, !NSApp.isHidden, !heldAway, own?.isAtWork != true else { return .own }
        let at = NSEvent.mouseLocation
        if controllers.contains(where: { c in c.window.isVisible && c.onCurrentSpace() && c.window.screen.map { NSMouseInRect(at, $0.frame, false) } == true }) { return .margin }
        return ProcessInfo.processInfo.systemUptime < comesBy ? .own : .elsewhere
    }
    // (Nor where one of its windows is seen as it is: on every Desktop, or put on this one by the person.)
    private var goesThere: Bool { !hidden && !NSApp.isHidden && desktop?.here == true && !(several ? controllers.filter { $0.desk == own?.at } : controllers).contains(where: \.isSeen) }
    // (It didn't come to it: the Dock is the person's again there.)
    private func whereShown() { if !hidden, own?.there == true { desktop?.onSpace(controllers.contains(where: \.isSeen)) } }
    // Everything Margin holds goes with it, the Dock is back, and nothing of Margin's is ordered in until it's shown again
    // (its base and its panel came straight back by themselves, the page with them, another app in front: 2026-12-23).
    private(set) var hidden = false
    // No window open: what Margin holds is hidden till one is there again. (Left bare on the Desktop, much of it has no
    // Dock icon to find it by.)
    private var heldAway = false
    func holdsAway(_ c: MarginWindowController) -> Bool { desktop != nil && !closingAll && !hidden && controllers.count == 1 && controllers.first === c }
    // `closes`: its last window. (Under the cover, where there's one: else the bare Desktop was seen as that came.)
    func holdAway(_ closes: (() -> Void)? = nil) async {
        // (Held away before: a window closed before it was ever shown. Its Desktop goes all the same.)
        if heldAway, closes == nil { return }
        if !heldAway { heldAway = true; await hideHeld() }
        // (One opened meanwhile: the Desktop is its by now, and what's held comes back as it's shown.)
        if closes == nil, !controllers.isEmpty { return }
        let closes = closes ?? {}
        guard let own else { return closes() }
        // (A small link window is open on the person's Desktop: Safari isn't hidden for it, HostEngine `goAway`, and without
        // Margin's Desktop its pages would be on theirs. That one stays, nothing to be seen on it, till Margin opens again or quits.)
        guard desktop?.small() == true else { return own.leave(covered: closes) }
        if !own.show(own: false, covered: closes) { closes(); own.uncover() }
    }
    func windowThere() {
        guard heldAway else { return }
        heldAway = false
        if !hidden { Task { await showHeld() } } // (hidden meanwhile: as Margin comes back)
    }
    var hideHeld: () async -> Void = {}
    var showHeld: () async -> Void = {}
    // By its own menu, or ⌘H over a page: what it holds first, never seen without Margin.
    func hide() {
        guard !hidden else { return }
        // (Its Desktop still being made: once it's there, under the same cover.)
        if let own, own.arriving { return own.whenThere { [weak self] in self?.hide() } }
        hidden = true
        // (On a Desktop of its own: the person's comes up meanwhile, and nothing of this is seen under Margin's cover.)
        // (Shown again before it came to that: nothing.)
        if !goesHome(covered: { [self] in if hidden { hideNow() } }) { hideNow() }
    }
    // The person's Desktop, with Margin hidden. (False: Margin's isn't the one shown. Still being made, or macOS only on its way
    // to it just then: from there once it is, or they're left on an empty one.)
    private var homeBy = 0.0
    @discardableResult
    private func goesHome(covered: @escaping () -> Void = {}) -> Bool {
        guard let own else { return false }
        if own.show(own: false, wanted: { [weak self] in self?.hidden == true }, ready: { [weak self] in self?.hidden == true && self?.letGo() == true }, covered: covered) { return true }
        homeBy = ProcessInfo.processInfo.systemUptime + 2
        if own.arriving { own.whenThere { [weak self] in if let self, hidden { goesHome() } } }
        return false
    }
    private func letGo() -> Bool { desktop?.heldFront() != true && desktop?.marginFront() != true }
    private func hideNow() {
        Task {
            await hideHeld()
            // (The app in front gone, macOS makes Margin the front one. Hidden before that had reached it, it came straight
            // back with all it holds, 2026-12-23.)
            for _ in 0..<40 where desktop?.marginFront() == true && !NSApp.isActive { try? await Task.sleep(for: .milliseconds(4)) }
            hidAt = ProcessInfo.processInfo.systemUptime
            own?.gathers()
            NSApp.hide(nil)
        }
    }
    private var hidAt = -1.0
    private func hides(_ on: Bool) {
        // (Back within a moment of its own hiding: that activation come late all the same, never the person.)
        if !on, ProcessInfo.processInfo.systemUptime - hidAt < 0.25 {
            Diagnostics.note("Margin came back by itself as it was hidden: hidden again")
            return DispatchQueue.main.async { NSApp.hide(nil) }
        }
        // (Hide Others picked in an app Margin holds: to macOS Margin is another app. The two are one, so it's back at once. With
        // ⌥ held it can be ⌥⌘ and a click on another app's Dock icon: known once that one is in front, and then all of it goes.)
        if on, !hidden, desktop?.hidesOthers() == true {
            Diagnostics.note("hidden by Hide Others in an app Margin holds: back with it")
            for wait in [CGEventSource.flagsState(.combinedSessionState).contains(.maskAlternate) ? 0.1 : 0, 0.2, 0.4] {
                DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in
                    guard let self, !hidden, NSApp.isHidden else { return }
                    if desktop?.heldFront() == true { NSApp.unhideWithoutActivation() } else { hides(true) }
                }
            }
            return
        }
        // (By its Dock icon's menu, or another app. The app shown goes last, and as the front one goes macOS may make Margin the
        // front app: that's no more the person than after its own hiding, so till it's all gone and a moment after.)
        if on, !hidden {
            hidden = true
            own?.gathers()
            hidAt = ProcessInfo.processInfo.systemUptime + 1
            Task { await hideHeld(); hidAt = ProcessInfo.processInfo.systemUptime }
        }
        if on { goesHome() } else {
            comesBy = ProcessInfo.processInfo.systemUptime + 1.5
            own?.comesUp({ [weak self] in self?.goesThere == true }, over: { [weak self] in self?.whereShown(); self?.own?.spreads() })
        }
        if on { hidesBars() }
        // (On its way to its own Desktop: the Dock gives up its strip there now, before the apps' windows come back, or macOS cuts
        // them to the height above it.)
        desktop?.onSpace(!on && (own?.there == true || controllers.contains(where: \.isSeen)))
        guard !on else { return }
        hidden = false
        for c in controllers {
            c.comesBack()
            c.settle()
            if !c.isShown { c.show() } // (its time to be shown came while Margin was hidden)
        }
        if !heldAway { Task { await showHeld() } }
    }
    // (macOS's own hides the apps shown here too.)
    func hideOthers() {
        for a in NSWorkspace.shared.runningApplications where a.activationPolicy == .regular && !a.isHidden && desktop?.ours(a.processIdentifier) == false { a.hide() }
    }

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
            let kind = self.keyWindow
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
        if desktop != nil, let k = lastKey, controllers.contains(where: { $0 === k }) { return k }
        return controllers.first { $0.window.isKeyWindow || $0.panel.isKeyWindow }
            ?? lastKey.flatMap { k in controllers.first { $0 === k } } ?? controllers.last
    }

    // Margin's menu bar (not in a test: its app's menu stays the test's).
    func installMenu() {
        guard options.installsMenu, !options.harness else { return }
        // (AppKit adds its own Enter Full Screen item to a View menu unless told not to: Margin never leaves full screen.)
        if options.alwaysFullScreen { UserDefaults.standard.register(defaults: ["NSFullScreenMenuItemEverywhere": false]) }
        if desktop != nil { menuTarget.hides(menu, { [weak self] in self?.hide() }, others: { [weak self] in self?.hideOthers() }) }
        NSApp.mainMenu = menu
        func its(_ id: String) -> NSMenu? { menu.items.lazy.flatMap { [$0.submenu] + ($0.submenu?.items.map(\.submenu) ?? []) }.compactMap { $0 }.first { $0.identifier?.rawValue == id } }
        (NSApp.windowsMenu, NSApp.servicesMenu, NSApp.helpMenu) = (its("margin.window-menu"), its("margin.services-menu"), its("margin.help-menu"))
    }

    // A new window the person asked for (⌘N, New Window, the core's `newWindow`): the space of the window it came
    // from (`from`, else the one in front: the core's window_space.rs), nothing shown, its palette open.
    // Not while an app is being opened or placed (the host engine's operation under way), nor while the first window
    // shows its last item again: the new window's Space made current then, the app couldn't join its own window's
    // Space and was left on the Desktop (the real Mac 2026-12-18 17:13:00, ⌘N a second after Margin opened). Held
    // instead, with a toast in the window it was asked in. The shell's: what's under way.
    var newWindowHeld: () -> (busy: Bool, resuming: Bool) = { (false, false) }
    var switching: () -> Bool = { false } // what's shown is about to change (the host engine's)
    nonisolated static func newWindowToast(busy: Bool, resuming: Bool, private isPrivate: Bool = false) -> String? {
        busy || resuming ? "Still opening an app. Try New \(isPrivate ? "Private " : "")Window again in a moment." : nil
    }

    // `private`: a private window (⇧⌘N), in the look of the one it came from. (A normal one asked for in a private window is on
    // the space of the normal one used last.)
    @discardableResult
    func openNew(from source: MarginWindowController? = nil, private isPrivate: Bool = false, palette: Bool = true) -> MarginWindowController? {
        var from = source ?? front ?? lastKey
        if !isPrivate, from?.isPrivate == true { from = lastNormal }
        let held = newWindowHeld()
        if let toast = Self.newWindowToast(busy: held.busy, resuming: held.resuming, private: isPrivate) {
            Diagnostics.note("New Window held: \(held.busy ? "an app being opened or placed" : "the first window showing its last item again")\(from.map { ", its toast in Margin's window \($0.id)" } ?? "")")
            if let from, let json = try? JSONSerialization.data(withJSONObject: ["type": "toast", "text": toast]),
               let text = String(data: json, encoding: .utf8) { from.push(text) }
            return nil
        }
        if lastCloses({ $0.opens(palette: palette, private: isPrivate) }) { return nil }
        // (One's on its way: after it.)
        if let own, own.arriving { own.whenThere { [weak self] in self?.openNew(from: source, private: isPrivate, palette: palette) }; return nil }
        // (…and once that one is in front with the keys: at once, macOS went back to it with the next one there, and put that one's
        // Desktop at the end of the row.)
        if case let left = arrivedAt + 0.35 - ProcessInfo.processInfo.systemUptime, left > 0 {
            DispatchQueue.main.asyncAfter(deadline: .now() + left) { [weak self] in self?.openNew(from: source, private: isPrivate, palette: palette) }
            return nil
        }
        return opens(from: from?.id, palette: palette, private: isPrivate)
    }
    private var arrivedAt = -1.0 // the last new window's Desktop there
    // The normal window used last; none: only private ones are open, or none at all.
    var lastNormal: MarginWindowController? {
        lastUsed(controllers.filter { !$0.isPrivate && !$0.closeHeld })
    }
    // What a private window has none of (Settings, Import …), asked for with one in front: in the normal one used last, brought
    // in front, or a new one.
    func settingsInNormal() { inNormal(.settings) }
    private func inNormal(_ action: MarginMenuAction) { inNormal { $0.runOnceDrawn(action) } }
    // Something to be answered (`json`: for the page), there too.
    func tellsInNormal(_ json: String) { inNormal { $0.pushOnceDrawn(json) } }
    private func inNormal(_ does: @escaping (MarginWindowController) -> Void) {
        guard let c = lastNormal else { return opensFor(does) }
        brings(c)
        does(c)
    }
    // In front, as the person's own pick of it.
    func brings(_ c: MarginWindowController) {
        uses(c)
        c.show()
    }

    @discardableResult
    func open(_ windowOptions: MarginWindowController.Options? = nil, from: Int? = nil, palette: Bool = false, private isPrivate: Bool = false, desk: Int = 0, wasOn: (space: String, more: Bool)? = nil) -> MarginWindowController {
        var o = windowOptions ?? MarginWindowController.Options()
        o.isPrivate = o.isPrivate || isPrivate
        o.harness = o.harness || options.harness
        o.singleSpace = options.singleSpace && !o.harness
        o.onDesktop = options.onDesktop
        o.alwaysFullScreen = o.alwaysFullScreen || options.alwaysFullScreen
        o.hostsWindowed = options.hostsWindowed && !o.alwaysFullScreen
        if windowOptions == nil { o.front = options.front }
        if windowOptions == nil, !o.harness { o.pageOutAfter = options.pageOutAfter }
        let controller = MarginWindowController(id: nextId, pages: pages, options: o)
        nextId += 1
        controller.owner = self
        controller.desk = desk
        controller.openedFrom = from
        controller.wasOn = wasOn
        controller.opensPalette = palette
        if let corners = hostedCorners { controller.hostedCorners = corners }
        if let bounds = hostedBounds { controller.hostedBounds = bounds }
        controller.window.picked = { [weak self, weak controller] in if let controller { self?.uses(controller) } }
        controller.window.onPageRectChange = { [weak self, weak controller] rect in
            guard let self, let controller else { return }
            self.onPageRect?(controller, rect)
        }
        controllers.append(controller)
        if !options.harness { pointer.start() }
        Diagnostics.note("Margin's window \(controller.id) opened\(controller.isPrivate ? ", private" : "") (\(controllers.count) open)\(from.map { ", from window \($0)" } ?? "")")
        onOpen?(controller)
        controller.load()
        return controller
    }

    // Margin opened again (its Dock icon, opened by hand): the window in front shown, or a new one. `normal`: for what goes into
    // no private window (a link from another app, a quick window's page): the normal one used last, or a new one.
    func reopen(normal: Bool = false) {
        guard !quitting else { return }
        // (The person's own doing, whoever was in front before: `picked`.)
        (unlessOne, before) = (nil, nil)
        // (Allowed since its window opened, or it didn't come then: a Desktop of its own after all.)
        if entersAfterAll() {
            if normal, lastNormal == nil, !controllers.allSatisfy(\.closeHeld) { opens() }
            return
        }
        if let front, !front.closeHeld, !(normal && front.isPrivate) { return front.show() }
        if normal {
            if let c = lastNormal { return brings(c) }
        } else if let other = controllers.last(where: { !$0.closeHeld }) { return other.show() }
        if !lastCloses({ $0.opens() }) { opens() }
    }
    // The spaces its normal windows are on, the one used last at the end: what a quit for a new version leaves for the next
    // start (ReopenNote.swift). A private one's pages are in no file: it's not among them.
    func spacesOpen(_ space: (Int) -> String?) -> [String] {
        controllers.filter { !$0.isPrivate && !$0.closeHeld }.sorted { (usedAt[$0.id] ?? 0, $0.id) < (usedAt[$1.id] ?? 0, $1.id) }.compactMap { space($0.id) }
    }
    // Back as they were, one after another before anything is shown in one: each on a Desktop of its own, on its space. The one
    // used last comes last, and shows again what it showed. (While an app opens, a new window waits: here for as long as it takes.)
    func reopen(_ spaces: [String]) {
        guard controllers.isEmpty, !quitting, let space = spaces.first else { return reopen() }
        comesBack(space, Array(spaces.dropFirst()))
    }
    private func comesBack(_ space: String, _ rest: [String], waited: Double = 0) {
        guard !quitting else { return }
        let held = newWindowHeld()
        if !controllers.isEmpty, held.busy || held.resuming {
            guard waited < 15 else { return Diagnostics.warn("\(rest.count + 1) of Margin's windows from before not opened again: another was showing something all the while") }
            return DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.comesBack(space, rest, waited: waited + 0.2) }
        }
        opens(wasOn: (space, !rest.isEmpty))
        guard let next = rest.first else { return }
        // (As for a ⌘N right after another: once this one's Desktop is there, and it has the keys.)
        let then = { [weak self] in
            DispatchQueue.main.asyncAfter(deadline: .now() + (self?.own == nil ? 0 : 0.35)) { self?.comesBack(next, Array(rest.dropFirst())) }
        }
        if let own { own.whenThere { then() } } else { then() }
    }
    func entersAfterAll(setUp: Bool = false) -> Bool {
        guard let own, !controllers.isEmpty, !hidden, own.entersAfterAll(setUp: setUp) else { return false }
        own.whenThere { [weak self] in
            guard let self, !hidden else { return own.uncover() }
            fillsDisplay()
            NSApp.activate()
            front?.show()
            opensUnder(own)
        }
        return true
    }
    // Its last window on its way out: what's asked for comes once that's gone. (Shown again meanwhile it closed all the same, and
    // Margin was left without one.)
    private var after: ((MarginWindows) -> Void)?
    private func lastCloses(_ then: @escaping (MarginWindows) -> Void) -> Bool {
        guard desktop != nil, !controllers.isEmpty, controllers.allSatisfy(\.closeHeld) else { return false }
        after = then
        return true
    }
    // Each on a Desktop of its own, there before it: the first one's as Margin opens, another's right after the one in use. (None to
    // be had: over the one in use, and why.)
    @discardableResult
    private func opens(from: Int? = nil, palette: Bool = false, private isPrivate: Bool = false, wasOn: (space: String, more: Bool)? = nil) -> MarginWindowController {
        let first = controllers.isEmpty, on = own?.at ?? 0
        var new: Int?
        if first { startsAsWindow() }
        if first { own?.enter() } else if own?.there == true, !hidden {
            new = own?.more()
            if new != nil { for c in controllers { c.floats(shown: false, small: false) } } // (their own Desktop's from here on)
        }
        let own = first || new != nil ? own : nil
        let c = open(from: from, palette: palette, private: isPrivate, desk: new ?? on, wasOn: wasOn)
        if !first, new == nil, self.own?.noMore == .full { c.replyOnceDrawn(Self.noRoom) }
        // (The active app once its Desktop is there: before that, over another app's full screen, macOS slid to the person's
        // Desktop at the same moment, and none was made, 2026-12-23.)
        own?.whenThere { [weak self] in
            guard let self else { return }
            if let new, own?.all[new] == nil {
                Diagnostics.note("own Desktop: none came for Margin's window \(c.id): on the one in use")
                c.desk = self.own?.at ?? on
            } else if new != nil, !c.closeHeld, controllers.contains(where: { $0 === c }) {
                uses(c) // (before Margin is active: the one left was the one in use still, and went back to its page)
                arrivedAt = ProcessInfo.processInfo.systemUptime
            }
            if !hidden { NSApp.activate() } // (hidden meanwhile: not back by itself)
            if let own { opensUnder(own) }
            // (macOS's Dock hung just then, as a display goes, 2026-12-24: its own Desktop once that's over, the person in Margin still.)
            if own?.missed == true {
                desktop?.afterHang { [weak self] in
                    guard let self, !quitting, desktop?.away == false else { return }
                    if entersAfterAll() { Diagnostics.note("own Desktop: the Dock answers again: made after all") }
                }
            }
        }
        return c
    }
    private static let noRoom = #"{"type":"toast","text":"macOS has no room for another Desktop, so this window is on the same one. Close one you don’t need in Mission Control."}"#
    // A window that has its Desktop to itself closes, others open: that goes too, and the one used last before it is there then.
    func takesDesktop(_ c: MarginWindowController) -> Bool {
        several && !closingAll && !quitting && !hidden && own?.all[c.desk] != nil && !controllers.contains { $0 !== c && $0.desk == c.desk }
    }
    func leavesDesktop(_ c: MarginWindowController, _ closes: @escaping () -> Void) {
        guard let own, takesDesktop(c), let next = lastUsed(controllers.filter { $0 !== c && !$0.closeHeld && own.all[$0.desk] != nil }) else { return closes() }
        let n = c.desk
        own.leave(n, next: next.desk, covered: { [weak self] in self?.clearsDesktop(n, next.desk); closes() }) { [weak self] in
            guard let self, !quitting else { return }
            spaceIsNew()
            if !hidden, front?.isSeen == true, desktop?.away != true || NSApp.isActive { NSApp.activate() }
        }
    }
    // Margin quits: the Dock and the menu bar back first, whatever the rest takes, and the person's Desktop at once: an app that
    // asks something first does it there. `then`: its own is gone. (Its Dock icon or a link meanwhile: nothing opens any more.)
    private(set) var quitting = false
    func quits(then: @escaping () -> Void) {
        quitting = true
        desktop?.leave()
        if let own { own.quits(covered: { [weak self] in for c in self?.controllers ?? [] { c.vanish() } }, then: then) } else { then() }
    }

    // Its picture for a veil, before one may be needed: taken as macOS slides already, it's cut at the slide's edge. (A few ms and
    // the size of the screen, kept for as long as an app just started may go into its full screen: HostEngine `leavesFull`.)
    private var veilPictures: [(image: CGImage, frame: CGRect)]?, veilTaken = 0
    func veilNears() {
        guard own != nil, !hidden, !quitting else { return }
        veilPictures = pictures()
        veilTaken += 1
        let mine = veilTaken
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { [weak self] in if self?.veilTaken == mine { self?.veilPictures = nil } }
    }
    private func pictures() -> [(image: CGImage, frame: CGRect)] {
        controllers.compactMap { c in ThemeCover.windowPicture(of: c.webView).map { ($0, c.panel.convertToScreen(c.webView.convert(c.webView.bounds, to: nil))) } }
    }
    // Margin's picture over the screen, or away again (HostEngine `veil`). A press on it goes to the window it's the picture
    // of: a row picked there is picked.
    func veil(_ v: HostVeil) {
        guard let own else { return }
        guard case .up(let through) = v else { return own.uncover() }
        guard !hidden, !quitting else { return }
        own.veil({ [self] in veilPictures ?? pictures() }, through: through) { [weak self] e in
            let at = NSEvent.mouseLocation
            guard let c = self?.controllers.first(where: { $0.panel.frame.contains(at) }) else { return }
            for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
                guard let press = NSEvent.mouseEvent(with: type, location: c.panel.convertPoint(fromScreen: at), modifierFlags: e.modifierFlags, timestamp: e.timestamp, windowNumber: c.panel.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) else { return }
                c.webView.window?.sendEvent(press)
            }
        }
    }

    // The cover over its opening away once its page is drawn.
    private func opensUnder(_ own: OwnDesktop, since: Double = ProcessInfo.processInfo.systemUptime) {
        guard front?.isShownAndDrawn != true || front?.isMeasured == false, ProcessInfo.processInfo.systemUptime - since < 2.5 else { return DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { own.uncover() } }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.01) { [weak self] in self == nil ? own.uncover() : self?.opensUnder(own, since: since) }
    }

    // (Run while Margin is the active app, its menu bar's: the app shown gets the activation back after, `menuItemRan`.)
    // Margin's own menu items held (the start screen up, HostedSession `startupShown`): none of them runs.
    var holdsMenu: () -> Bool = { false }
    // Margin made the window server's front process, `window` its window, as a click would (the shell's: the host
    // engine's private call); false: not taken (AppKit's activation tried then).
    var takeFront: (Int) -> Bool = { _ in false }
    func perform(_ action: MarginMenuAction) {
        if action == .about { return showAbout() }
        if holdsMenu() { return Diagnostics.note("Margin's menu: \(action.rawValue) not now, the start screen is up") }
        // (A new version is ready: the item is Restart to Update then.)
        if action == .checkUpdates, menuFacts(menuWindow).update, let onRestartToUpdate { return onRestartToUpdate() }
        if action == .newWindow || action == .newPrivateWindow { openNew(private: action == .newPrivateWindow); return }
        if menuWindow?.isPrivate == true, MarginMenuAction.leavesPrivate.contains(action) { return inNormal(action) }
        // (No window: one first, and it's done there. The rest has nothing to act on.)
        if controllers.allSatisfy(\.closeHeld), MarginMenuAction.opensWindow.contains(action) { return opensFor { $0.runOnceDrawn(action) } }
        // (The one on the Space shown: never a window the person isn't looking at, the last key one in another Space.)
        // (On the Desktop all of them are there, one over the others: the one in use.)
        if action == .closeWindow, let shown = desktop != nil ? front : controllers.first(where: { $0.window.isOnActiveSpace && $0.window.isVisible }) {
            shown.run(action)
            return
        }
        // (Next and Previous Tab as their keys do them, the shell's `runHosted`: the core told the pick is a cycle's.)
        if action == .nextTab || action == .previousTab, let front { onTabKey?(front.id) }
        front?.run(action, held: NSApplication.shared.currentEvent.map { $0.type == .keyDown && $0.isARepeat } ?? false)
        front?.menuItemRan()
    }
    var onTabKey: ((Int) -> Void)?
    var onRestartToUpdate: (() -> Void)? // (updates/ShellUpdates.swift)

    private func opensFor(_ does: @escaping (MarginWindowController) -> Void) {
        if !lastCloses({ does($0.opens()) }) { does(opens()) }
    }

    // Edit's items (MarginMenuTarget): whose they are now.
    enum EditHolder: Equatable { case own, field, page }
    static func editHolder(keyWindow: KeyWindow, fieldWantsKeys: Bool, shown: Bool) -> EditHolder {
        if keyWindow == .other { return .own }
        return fieldWantsKeys ? .field : shown ? .page : .own
    }
    private func editGoes(_ key: MarginMenu.EditKey) -> MarginMenuTarget.EditGoes {
        let c = menuWindow, pid = c.flatMap { c in c.pageState == .shown ? c.hosted.flatMap { c.hostedPid($0) } : nil }
        switch Self.editHolder(keyWindow: keyWindow, fieldWantsKeys: c?.pageWantsKeyboard == true, shown: pid != nil) {
        case .own: return .own
        case .field: return c.map { .field($0.panel.firstResponder ?? $0.webView) } ?? .own
        case .page:
            guard let c, let pid else { return .own }
            return .page { [weak self] in
                // (Margin the front app, by its Dock icon: the page has the keys back first, `menuItemRan`.)
                let waits = c.appActive() ? 0.25 : 0
                c.menuItemRan()
                DispatchQueue.main.asyncAfter(deadline: .now() + waits) { self?.sendsKey(key, pid) }
            }
        }
    }
    private var keyWindow: KeyWindow {
        guard let key = NSApp.keyWindow else { return .none }
        return controllers.contains { $0.panel === key } ? .panel : controllers.contains { $0.window === key } ? .base : .other
    }
    // Its key pressed and let go in the page's app, by the letter the keyboard types. (The tests' is their own.)
    lazy var sendsKey: (MarginMenu.EditKey, pid_t) -> Void = { key, pid in
        guard let us = ["z": kVK_ANSI_Z, "x": kVK_ANSI_X, "c": kVK_ANSI_C, "v": kVK_ANSI_V, "a": kVK_ANSI_A][key.key] else { return }
        for down in [true, false] {
            guard let press = CGEvent(keyboardEventSource: nil, virtualKey: KeyboardLetters.keyCode("Key" + key.key.uppercased(), us: us), keyDown: down) else { return }
            press.flags = key.shift ? [.maskCommand, .maskShift] : .maskCommand
            press.postToPid(pid)
        }
    }

    func becameKey(_ controller: MarginWindowController) {
        lastKey = controller
        if pipMade { pip.look = controller.look } // (its own space's theme, told while another window was in front)
        usedAt[controller.id] = (usedAt.values.max() ?? 0) + 1
        for c in controllers { c.sayFront() }
        onKey?(controller.id)
    }
    // Several windows on the Desktop: the one in use on its display is in front, the others lie whole under its base.
    // (What it shows on its way into its place, its loader not up: the window left stays in view until then, its own app in
    // it, and both change in one step, as at a switch: `came`.)
    private(set) weak var leaving: MarginWindowController?
    func uses(_ c: MarginWindowController) {
        if goes(to: c) { return }
        own?.uses(c.desk)
        let was = lastKey, seen = leaving ?? was
        leaving = nil
        if was !== c { becameKey(c) }
        guard controllers.count > 1 else { return }
        if c.waits, let seen, seen !== c, seen.window.isVisible, isOver(seen, c) { leaving = seen; return }
        turn(to: c)
    }
    private func turn(to c: MarginWindowController) {
        defer { forgetsKeys() }
        c.coverBar() // (before the other's goes: never the menu bar between the two)
        c.used(true) // (first: its base right under its app, its panel over the other's; that one is out of sight by then)
        for o in controllers where o !== c { o.used(false) }
        paneSceneChanged() // (presses go by it: to the one in front only)
    }
    // What it shows is in its place, or its loader is up: in front now, the one left under it.
    func came(_ c: MarginWindowController) {
        guard leaving != nil, front === c else { return }
        leaving = nil
        c.panel.displayIfNeeded()
        CATransaction.flush() // (its hole on its way to the screen before its panel is)
        turn(to: c)
    }
    // (By display: with the one in use on another display, the one used last on this one is still over the rest.)
    private var usedAt: [Int: Int] = [:]
    // Two on one Desktop, one over the other.
    private func isOver(_ a: MarginWindowController, _ b: MarginWindowController) -> Bool { a.desk == b.desk && a.window.frame == b.window.frame }
    func over(_ c: MarginWindowController) -> MarginWindowController? {
        guard desktop != nil, controllers.count > 1, c.isShown else { return nil }
        let here = controllers.filter { $0.window.isVisible && isOver($0, c) }
        guard let f = here.first(where: { $0 === leaving }) ?? here.max(by: { usedAt[$0.id] ?? 0 < usedAt[$1.id] ?? 0 }), f !== c else { return nil }
        return f
    }
    // macOS's ⌘` past the last window of the app shown: on to the next Margin window on that display, if there's one, its Desktop with it.
    func turns(from c: MarginWindowController) -> Bool {
        let there = controllers.filter { $0.window.frame == c.window.frame }
        guard there.count > 1, secondWindows().isEmpty, let i = there.firstIndex(where: { $0 === c }) else { return false }
        // (Once a press: the next one's own stop can have the keys while ⌘ is still held.)
        let now = ProcessInfo.processInfo.systemUptime
        if now - turnedAt > 0.4 { turnedAt = now; uses(there[(i + 1) % there.count]) }
        return true
    }
    private var turnedAt = -1.0
    // What macOS's ⌘` stops at (MarginWindowController): round the window in use.
    fileprivate private(set) lazy var stops: [TurnStop] = options.harness || !options.onDesktop ? [] : (0..<3).map { _ in TurnStop { [weak self] in self?.front?.stopHasKeys() } }
    // A Margin window brought in front (its item from another window comes back: HostedSession `focused`).
    var onKey: ((Int) -> Void)?
    // A press on a window's card (its item in another Margin window): the item back there, as when it's brought in front.
    func cardPressed(_ controller: MarginWindowController) {
        Diagnostics.note("Margin's window \(controller.id): its card pressed: its item back here")
        onKey?(controller.id)
    }

    // One closed a moment ago: the keys its panel leaves are macOS's to give, to any window of Margin's (`turnPressed`).
    private var closedAt = -Double.infinity
    var closedLately: Bool { ProcessInfo.processInfo.systemUptime - closedAt < 0.3 }
    func closed(_ controller: MarginWindowController) {
        let looked = !closingAll && !options.harness && (controller.closedWhereLooked || controller.isSeen)
        controllers.removeAll { $0 === controller }
        if lastKey === controller { lastKey = nil }
        closedAt = ProcessInfo.processInfo.systemUptime
        controller.teardown() // (closing already)
        if controllers.isEmpty {
            pointer.stop()
            desktop?.leave()
            stops.forEach { $0.orderOut(nil) }
            if desktop != nil, !closingAll, !hidden { Task { await holdAway() } }
            if let after, !closingAll, !quitting { DispatchQueue.main.async { [weak self] in if let self { after(self) } } }
            after = nil
        }
        Diagnostics.note("Margin's window \(controller.id) closed (\(controllers.count) open; Margin keeps running)")
        onClosed?(controller.id, closingAll)
        paneSceneChanged()
        // (Closed where the person was looking: another Margin window shown, its Space made current once macOS has taken
        // the closed one's down, never the Desktop macOS falls back to; the real Mac 2026-12-18 18:05:17.)
        guard looked, let next = lastKey ?? lastUsed(controllers) else { return }
        if desktop != nil {
            uses(next)
            if controllers.count == 1 { next.used(true) }
            return
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self, weak next] in
            guard let self, let next, !next.isClosed, !self.controllers.contains(where: \.isSeen) else { return }
            let front = self.takeFront(next.window.windowNumber)
            if !front { NSApp.activate(ignoringOtherApps: true) }
            next.window.makeKeyAndOrderFront(nil)
            Diagnostics.note("Margin's window \(next.id) shown after window \(controller.id) closed")
        }
    }

    // The screen held still by a freeze, or shown again (the host system's, from its freezer): each window's theme cover
    // holds its reveal meanwhile (ThemeCover `hold`).
    func screenHeld(_ on: Bool) { for c in controllers { c.cover.hold(on) } }

    func closeAll() {
        endPaneTap("Margin quits")
        closingAll = true
        desktop?.leave()
        for c in controllers { c.close() }
        controllers = []
        lastKey = nil
        pointer.stop()
        closingAll = false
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
        let core = PaneClickCore(focuser: AXPaneFocus(activator: self?.paneActivator()), report: report)
        core.said = said
        core.moved = { pid, window in DispatchQueue.main.async { MainActor.assumeIsolated { self?.onWindowMoved?(pid, window) } } }
        core.onPress = { window in DispatchQueue.main.async { MainActor.assumeIsolated {
            for c in self?.controllers ?? [] { c.windowPressed(window) }
            self?.onWindowPressed?(window)
        } } }
        core.gave = { at, number in DispatchQueue.main.async { MainActor.assumeIsolated { for c in self?.controllers ?? [] { c.pressed(at, number: number) } } } }
        core.comesUp = { window, done in DispatchQueue.main.async { MainActor.assumeIsolated { if let up = self?.onComesUp { up(window, done) } else { done() } } } }
        core.zoomed = { window in DispatchQueue.main.async { MainActor.assumeIsolated { self?.onWindowZoomed?(window) } } }
        core.habits = WindowHabits(UserDefaults.standard.dictionary(forKey: WindowHabits.key) as? [String: [String]] ?? [:])
        core.habits.saved = { all in DispatchQueue.main.async { UserDefaults.standard.set(all, forKey: WindowHabits.key) } }
        return PaneClickTap(core: core, said: said)
    }
    var paneActivator: () -> PaneActivator? = { nil } // (the window server's records, for a split's window under another)
    // A press on Margin's own panel through the same tap (docs/SIDEBAR-PRESS.md): wanted while a Margin window on the
    // current Space hosts and the part isn't off (`defaults write com.unibox.margin MarginSidebarTap -bool NO`: today's
    // hand-back after a routed press). Its delivery is public calls only (PaneClickTap.swift `PanelEvents`): no records
    // needed. A test's stand-in answers its own.
    var sidebarTap: () -> Bool = { UserDefaults.standard.object(forKey: "MarginSidebarTap") as? Bool != false }
    var onWindowMoved: ((pid_t, Int) -> Void)? // a windowed app's window moved by a drag the tap ended: put back
    var onAppStarts: ((pid_t) -> Void)? // an app is being opened, by anybody
    var onFrontApp: ((pid_t?) -> Void)? // each change of the front app (NSWorkspace's, the tap's focus)
    // Safari's windows have no toolbar (HostEngine `onBare`, SafariBare.swift): each window's page told (`hostBare`), so
    // its split draws no band above a stacked Safari pane; a window opened later told as its page draws.
    private(set) var safariBare = false
    func setSafariBare(_ on: Bool) {
        guard on != safariBare else { return }
        safariBare = on
        for c in controllers { c.sayBare() }
    }
    var paneTapTrusted: () -> Bool = { SafariAX.trusted }
    var paneTapGrace: TimeInterval = 1
    var onPaneClick: ((MarginWindowController, PaneClickResult) -> Void)?
    var onWindowPressed: ((Int) -> Void)? // a press in a hosted window, one shown alone too
    var onComesUp: ((Int, @escaping @Sendable () -> Void) -> Void)? // a press waits for the split to be over another app's window
    var onWindowZoomed: ((Int) -> Void)? // a double click in its title bar that went on to it
    private(set) var paneTap: PaneClickTapping?
    private var splitScene: PaneClickScene? // the split's panes as the tap has them
    // The pane the pointer comes into has the keys (PaneHover.swift).
    private(set) lazy var paneHover: PaneHover = {
        let h = PaneHover()
        h.scene = { [weak self] in self?.splitScene.flatMap { self?.hoverFocus() == true ? $0 : nil } }
        h.ask = { [weak self] at in if self?.menusTracking == 0 { self?.paneTap?.hovered(at, ours: NSApp.isActive || NSApp.keyWindow != nil) } }
        return h
    }()
    // Off, a pane is focused by a click in it (`defaults write com.unibox.margin MarginHoverFocus -bool NO`, asked at each move).
    var hoverFocus: () -> Bool = { UserDefaults.standard.object(forKey: "MarginHoverFocus") as? Bool != false }
    private(set) var paneTapsMade = 0 // (the tests read them)
    private(set) var paneTapsEnded = 0
    private var paneTapEnd: DispatchWorkItem?
    private var paneTapRefusedSaid = false
    private var closingAll = false
    private var quitObserver: NSObjectProtocol?

    // A Margin window's panes changed (its holes, a field of Margin's took or let go of the keys, the Space changed, a
    // window closed): the tap made, told, or let go. The split's panes, and every hosting window's panel with them, or
    // alone (docs/SIDEBAR-PRESS.md).
    func paneSceneChanged() {
        guard !isHeld else { splitScene = nil; return paneTap?.update(nil) ?? () } // (a press in Mission Control is that one's)
        let split = closingAll ? nil : controllers.lazy.compactMap { $0.paneScene }.first
        splitScene = split
        let panels = closingAll || !sidebarTap() ? [] : controllers.compactMap { $0.panelScene }
        var scene = split
        if !panels.isEmpty {
            if scene == nil { scene = PaneClickScene(marginWindows: controllers.flatMap { [$0.window.windowNumber, $0.panel.windowNumber] }.filter { $0 > 0 }) }
            scene?.panels = panels
            scene?.stay = controllers.flatMap(\.stayScene)
        }
        if let down = desktop?.barDown { scene?.barDown = down } else if desktop?.menuBar.much.isEmpty == false { scene?.marginWindows.append(PaneClick.menuBar) }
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
        if case .delivered = r.outcome, r.crossApp { onFrontApp?(r.pid) } // (its app the front one)
        guard let c = controllers.first(where: { $0.visibleHosts.contains { $0.window == r.window } }) else { return }
        onPaneClick?(c, r)
    }

    // Sent as the core's call that changed it ends (`sendStates`: HostedSession `onCallOver`, a page's request answered);
    // what's changed in another way, with this turn of the main thread.
    private var statesDue = false
    private func sourceChanged() {
        for c in controllers { c.stateChanged() }
        guard !statesDue else { return }
        statesDue = true
        DispatchQueue.main.async { [weak self] in
            self?.statesDue = false
            self?.sendStates()
        }
    }
    func sendStates() { for c in controllers { c.sendState() } }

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

// (`placePlates`.)
private final class Plate: NSWindow {
    init() {
        super.init(contentRect: .zero, styleMask: .borderless, backing: .buffered, defer: false)
        isReleasedWhenClosed = false
        animationBehavior = .none
        hasShadow = false
        ignoresMouseEvents = true
        isExcludedFromWindowsMenu = true
        collectionBehavior = [.canJoinAllApplications, .fullScreenNone, .ignoresCycle, .transient] // (the last: not in Mission Control, as the base)
    }
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

// A window with nothing in it that macOS's ⌘` turns to in place of what lies behind Margin (MarginWindowController `stops`).
// It can have the keys, else macOS makes Margin the front app and leaves them where they are.
private final class TurnStop: NSWindow {
    private let turnedTo: () -> Void
    var open = true
    init(_ turnedTo: @escaping () -> Void) {
        self.turnedTo = turnedTo
        super.init(contentRect: .zero, styleMask: .borderless, backing: .buffered, defer: false)
        isReleasedWhenClosed = false
        animationBehavior = .none
        hasShadow = false
        isOpaque = false
        backgroundColor = .clear
        ignoresMouseEvents = true
        isExcludedFromWindowsMenu = true
        collectionBehavior = [.canJoinAllApplications, .fullScreenNone, .participatesInCycle]
    }
    override var canBecomeKey: Bool { open }
    override var canBecomeMain: Bool { false }
    override func becomeKey() { super.becomeKey(); turnedTo() }
    override func keyDown(with event: NSEvent) {} // (for the few ms it has them: no beep)
}
