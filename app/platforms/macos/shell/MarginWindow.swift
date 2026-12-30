// Margin's own window: two windows, one exactly over the other (docs/WINDOWED-HOSTING.md "The windows, from the front").
// Where Margin hosts (macOS 27 and later, `onDesktop`) neither is ever in full screen: they lie over the display's whole
// full-screen area, on a Desktop of Margin's own. Before 27 nothing is hosted, and the base has a full-screen Space of its
// own (`locksFullScreen`: AppKit's toggle refused once it's in).
//
// - MarginWindow: the base, at the ordinary level, opaque: the page's ground, under the apps shown. On the Desktop it never has
//   the keys. `pageRect` is the page area in the window server's coordinates (top left, points), published with
//   `onPageRectChange` by its controller (MarginWindowController.swift) from the UI's own layout report (`<m-page>`,
//   ui/render.ts measure()) and the window's frame.
// - MarginPanel: what's drawn and what takes the mouse and, when a field of Margin's wants them, the keys: the web
//   view, the ground with the hole (WindowGroundView), the catch fill (PassThrough.swift). A non-activating panel, so a press
//   in Margin's UI never makes Margin the active app and the hosted app keeps its active look (as Spotlight's panel does).
//   A press in a theme's drag region (`<m-drag-region>`) moves the window, a double press zooms it; the window's buttons are
//   the theme's own (`<m-window-controls>`), macOS's out of sight under them.
// - MarginWindowGeometry: the arithmetic, on its own (tests/margin-window-tests.swift).
// - MarginMenu: Margin's menu bar in this mode (its menu items, no global hot keys).
//
// In the tests (`harness`) neither window is ever on a display: AppKit makes a
// titled window asked for off every display on the main one (seen 2026-11-15),
// so it's put back where it was asked for at once; they're ordered in only while
// their frame is off every display (as the overlays' tests' panels were), a frame
// that touches one is refused, AppKit never moves them onto one, nothing is made
// key.

import AppKit
import MarginCore

final class MarginWindow: NSWindow {
    static let style: NSWindow.StyleMask = [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView]
    static let minimum = NSSize(width: 640, height: 420)

    var harness = false
    // The page area, top left, in points (nil: not measured at this size yet).
    private(set) var pageRect: CGRect?
    private(set) var pageRadius: CGFloat = 0
    var onPageRectChange: ((CGRect?) -> Void)?
    // Always full screen (MarginWindowController.Options.alwaysFullScreen): AppKit's toggle (the green button, a menu
    // item anywhere) refused while it's in full screen; into it always taken.
    var locksFullScreen = false
    private(set) var refusedToggles = 0

    // An ordinary window on a Desktop, the page's ground under the apps shown (never full screen).
    private(set) var onDesktop = false
    // (Neither: AppKit raises the main window over the app shown each time Margin is made active.)
    override var canBecomeKey: Bool { !onDesktop && super.canBecomeKey }
    override var canBecomeMain: Bool { !onDesktop && super.canBecomeMain }
    // (Picked in the Window menu: the one in use, not this window alone over the apps shown.)
    var picked: () -> Void = {}
    override func makeKeyAndOrderFront(_ sender: Any?) { onDesktop ? picked() : super.makeKeyAndOrderFront(sender) }
    // (A press on it, beside a small app, with another app in front: macOS raises it, over Margin's panel too, which is at its
    // level then. The sidebar was gone for up to eight frames, 2026-12-23.)
    var pressed: () -> Void = {}
    override func sendEvent(_ event: NSEvent) {
        super.sendEvent(event)
        if onDesktop, event.type == .leftMouseDown || event.type == .rightMouseDown { pressed() }
    }

    init(frame topLeft: CGRect, harness: Bool, singleSpace: Bool = false, onDesktop: Bool = false) {
        self.harness = harness
        super.init(contentRect: ScreenGeometry.appKitRect(topLeft), styleMask: onDesktop ? [.borderless] : Self.style, backing: .buffered, defer: false)
        titlebarAppearsTransparent = true
        titleVisibility = .hidden
        title = "Margin"
        // The session restores its own window and selected item. AppKit must
        // not reserve another full-screen slot for the previous base window.
        isRestorable = false
        // (Clear: it draws nothing; its panel draws Margin's UI, filled everywhere but the hole. Not opaque to AppKit.)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        isReleasedWhenClosed = false
        isMovableByWindowBackground = false
        tabbingMode = .disallowed // ⌘T is Margin's (a new tab in its UI), never AppKit's window tabs
        collectionBehavior = [.fullScreenPrimary, .managed]
        minSize = Self.minimum
        if !harness, singleSpace {
            collectionBehavior.insert(.fullScreenAllowsTiling)
            minFullScreenContentSize = NSSize(width: 1, height: 32)
        }
        animationBehavior = harness ? .none : .documentWindow
        if onDesktop {
            self.onDesktop = true
            // (Stage Manager leaves it where it is; macOS's own ⌘` never turns to it, over the app shown.)
            // (Transient: Mission Control leaves it out. It had it as a window of its own beside Margin's panel, a dark ghost of
            // it 30 pt down, 2026-12-24. What's seen through the panel's holes there: PaneFill.)
            collectionBehavior = [.canJoinAllApplications, .fullScreenNone, .ignoresCycle, .transient]
            isOpaque = true
            backgroundColor = .windowBackgroundColor
            isMovable = false
            animationBehavior = .none
        }
        // (Made, AppKit put it on the main display: back off every display before anything orders it in.)
        if harness { setFrame(ScreenGeometry.appKitRect(topLeft), display: false) }
    }

    var onADisplay: Bool { NSScreen.screens.contains { $0.frame.intersects(frame) } }

    // macOS's own three buttons, out of sight: the theme draws the window's. AppKit can draw the title bar separately
    // during its full-screen slide, even with the base at alpha zero. It can also replace the buttons. Restore only the
    // ones we actually hid.
    private var hiddenButtons: [NSButton] = []
    func hideButtons() {
        for type in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] {
            guard let button = standardWindowButton(type), !button.isHidden else { continue }
            if !hiddenButtons.contains(where: { $0 === button }) { hiddenButtons.append(button) }
            button.isHidden = true
        }
    }

    func restoreButtons() {
        for button in hiddenButtons { button.isHidden = false }
        hiddenButtons.removeAll()
    }

    override func toggleFullScreen(_ sender: Any?) {
        if locksFullScreen, styleMask.contains(.fullScreen) {
            refusedToggles += 1
            return Diagnostics.note("Margin's window: leaving full screen refused (Margin is always full screen)")
        }
        super.toggleFullScreen(sender)
    }

    func setPageRect(_ rect: CGRect?, radius: CGFloat) {
        guard rect != pageRect || radius != pageRadius else { return }
        pageRect = rect
        pageRadius = radius
        onPageRectChange?(rect)
    }

    // A test's window is ordered in only off every display, whatever asks (every order call comes through here).
    private(set) var refusedOrders = 0
    override func order(_ place: NSWindow.OrderingMode, relativeTo otherWin: Int) {
        guard harness, place != .out, onADisplay else { return super.order(place, relativeTo: otherWin) }
        refusedOrders += 1
        Diagnostics.warn("harness: not ordering Margin's window in on a display (\(frame))")
    }

    // A test's window stays where it was put (AppKit keeps a titled window's title bar on a display).
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect {
        harness || onDesktop ? frameRect : super.constrainFrameRect(frameRect, to: screen)
    }

    override func setFrame(_ frameRect: NSRect, display flag: Bool) {
        if harness, NSScreen.screens.contains(where: { $0.frame.intersects(frameRect) }) {
            return Diagnostics.warn("harness: not putting Margin's window on a display (\(frameRect))")
        }
        super.setFrame(frameRect, display: flag)
    }
}

// Margin's UI over its full-screen window (DECISIONS.md "Margin's UI in a panel that never makes Margin active",
// 2026-11-17): a borderless, non-activating, see-through panel exactly over MarginWindow, its child window (so it's in
// Margin's Space and moves with it), at that window's level. A press in it doesn't make Margin the active app: the
// hosted app stays active and keeps its active look. Key only while `allowKey` (a field of Margin's wants the keys:
// nothing else): a non-activating panel can be key while another app is active (Spotlight's way). Never main.
final class MarginPanel: NSPanel {
    static let behavior: NSWindow.CollectionBehavior = [.fullScreenAuxiliary, .ignoresCycle]
    var harness = false
    var allowKey = false
    weak var base: MarginWindow?
    // Where a press moves the window (the theme's <m-drag-region>s), top left in the content.
    var dragRegions: [CGRect] = []
    // Presses that moved or zoomed the window (the tests read it), and every press Margin's UI got (a press over the
    // hole never comes here: it's the hosted app's).
    private(set) var drags = 0
    private(set) var presses = 0
    private(set) var refusedOrders = 0
    // A press in it ended (the main button let go), where (top left in its content), and its event number (the press's:
    // a release has its press's number), how a press the press tap delivered here is known (docs/SIDEBAR-PRESS.md).
    var pressEnded: ((CGPoint, Int) -> Void)?
    var regionPressed: (NSEvent) -> Void = { _ in } // a press in one of those, on the Desktop

    init(frame topLeft: CGRect, harness: Bool) {
        self.harness = harness
        super.init(contentRect: ScreenGeometry.appKitRect(topLeft), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        isOpaque = false
        backgroundColor = .windowBackgroundColor
        hasShadow = false
        hidesOnDeactivate = false
        isFloatingPanel = false
        becomesKeyOnlyIfNeeded = true
        isReleasedWhenClosed = false
        isExcludedFromWindowsMenu = true
        animationBehavior = .none
        collectionBehavior = Self.behavior
        acceptsMouseMovedEvents = true
        ignoresMouseEvents = false
        if harness { setFrame(ScreenGeometry.appKitRect(topLeft), display: false) }
    }

    override var canBecomeKey: Bool { allowKey }
    override var canBecomeMain: Bool { false }
    var lostKey: (() -> Void)?
    override func resignKey() { super.resignKey(); lostKey?() }

    var onADisplay: Bool { NSScreen.screens.contains { $0.frame.intersects(frame) } }

    override func order(_ place: NSWindow.OrderingMode, relativeTo otherWin: Int) {
        guard harness, place != .out, onADisplay else { return super.order(place, relativeTo: otherWin) }
        refusedOrders += 1
        Diagnostics.warn("harness: not ordering Margin's panel in on a display (\(frame))")
    }

    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect {
        harness ? frameRect : super.constrainFrameRect(frameRect, to: screen)
    }

    override func setFrame(_ frameRect: NSRect, display flag: Bool) {
        if harness, NSScreen.screens.contains(where: { $0.frame.intersects(frameRect) }) {
            return Diagnostics.warn("harness: not putting Margin's panel on a display (\(frameRect))")
        }
        super.setFrame(frameRect, display: flag)
    }

    override func sendEvent(_ event: NSEvent) {
        if event.type == .leftMouseDown { presses += 1 }
        if event.type == .leftMouseDown, !dragRegions.isEmpty {
            let p = event.locationInWindow
            let topLeft = CGPoint(x: p.x, y: frame.height - p.y)
            if MarginWindowGeometry.inDragRegion(topLeft, dragRegions) {
                drags += 1
                // (The window moved is the base; the panel, its child, moves with it. A test's window never moves.)
                // (Not on the Desktop, where it stays over its display: AppKit's drag doesn't ask whether the window can be moved.)
                // (But a new one, smaller than it: that's moved, and made large.)
                if !harness, let base { if !base.onDesktop { if event.clickCount == 2 { base.zoom(nil) } else { base.performDrag(with: event) } } else { regionPressed(event) } }
                return
            }
        }
        super.sendEvent(event)
        if event.type == .leftMouseUp { pressEnded?(CGPoint(x: event.locationInWindow.x, y: frame.height - event.locationInWindow.y), event.eventNumber) }
    }
}

enum MarginWindowGeometry {
    // The content's frame from the top left (window server coordinates): the whole window, its content
    // drawn under the transparent title bar (windowed), or the whole display (full screen).
    static func content(of appKitFrame: CGRect, mainHeight: CGFloat = ScreenGeometry.mainHeight) -> CGRect {
        ScreenGeometry.appKitRect(appKitFrame, mainHeight: mainHeight)
    }

    // Whether a layout was measured at the content's present size (one from before a resize is followed by the right one).
    // (The core's: core/page/area.rs.)
    static func measuredAt(_ layout: PageLayout, _ size: CGSize) -> Bool {
        margin_page_measured_at(layout.width, layout.height, MarginRect(x: 0, y: 0, width: Double(size.width), height: Double(size.height)))
    }

    // The page area in the window server's coordinates: the content (top left) less the layout's insets.
    // Nil until the layout is one measured at the content's size, or if it leaves no area. (The core's.)
    static func pageRect(layout: PageLayout, content: CGRect) -> CGRect? {
        var out = MarginRect()
        return margin_page_rect(layout.insets, layout.width, layout.height, content.raw, &out) ? CGRect(out) : nil
    }

    // Where a new window lies over the ones there (⌘N; AppKit's coordinates, `area`: the display's place for Margin): smaller
    // than it, in its middle, and each next one a step down and to the right of those there, as macOS lays out an app's. Past
    // the edge: from the top left again. Every place taken: over the one that's been there the longest.
    static let newStep: CGFloat = 28
    static func newFrame(in area: CGRect, beside taken: [CGRect]) -> CGRect {
        let w = min(area.width, max(MarginWindow.minimum.width, (area.width * 0.72).rounded())), h = min(area.height, max(MarginWindow.minimum.height, (area.height * 0.76).rounded()))
        let middle = CGRect(x: (area.midX - w / 2).rounded(), y: (area.midY - h / 2).rounded(), width: w, height: h)
        // (Some of the display is left on every side.)
        let steps = max(0, Int((min(area.width - w, area.height - h) / 2 - 12) / newStep))
        let places = (Array(0...steps) + (steps > 0 ? Array((-steps)...(-1)) : [])).map { middle.offsetBy(dx: CGFloat($0) * newStep, dy: CGFloat(-$0) * newStep) }
        return places.first { p in !taken.contains { abs($0.minX - p.minX) < newStep / 2 && abs($0.maxY - p.maxY) < newStep / 2 } } ?? places[taken.count % places.count]
    }

    // One where it was left, on a display that may be another size by now: no larger than that, its top on it and enough of it in
    // view to take hold of. Nil: nothing of it is there any more.
    static func newKept(_ place: CGRect, in area: CGRect) -> CGRect? {
        let seen = place.intersection(area)
        guard seen.width > 120, seen.height > 80 else { return nil }
        let size = CGSize(width: min(place.width, area.width), height: min(place.height, area.height))
        let x = min(max(place.minX, area.minX + 120 - size.width), area.maxX - 120), top = min(max(place.maxY, area.minY + 80), area.maxY)
        return CGRect(x: size.width == place.width ? x : area.minX, y: top - size.height, width: size.width, height: size.height)
    }

    static func inDragRegion(_ p: CGPoint, _ regions: [CGRect]) -> Bool { regions.contains { $0.contains(p) } }

    // A display's full-screen layout area (top left): its frame below the camera housing, where a full-screen
    // window (Margin's, and a hosted window's in its own Space) is laid out.
    static func fullScreenArea(_ screen: NSScreen) -> CGRect {
        var frame = screen.frame
        frame.size.height -= screen.safeAreaInsets.top
        return ScreenGeometry.appKitRect(frame)
    }
}

// What the app has that it didn't always (the core's list: ffi/src/features.rs), where the Swift has to know too: the
// menu bar's items and what ⌃⌘I opens. Its page asks its own hello.
enum AppFeature: String, CaseIterable {
    case ask, themeChanges, importing, firstStart
    static let here = Set(allCases.filter { KeysCore.bytes($0.rawValue) { margin_has_feature($0, $1) } })
}

// ---- Margin's menu bar ----

enum MarginMenuAction: String, CaseIterable {
    case settings = "settings"
    case ask = "ask", editTheme = "edit-theme", themeChanges = "theme-changes" // each only where the app has it (`AppFeature`)
    case newTab = "new-tab", newWindow = "new-window", newPrivateWindow = "new-private-window", closeTab = "close-tab", closeWindow = "close-window", minimize, toggleSidebar = "toggle-sidebar", fullPage = "full-page"
    case about = "about", setUp = "set-up", importBrowser = "import-browser"
    case reopenTab = "reopen-tab", pinTab = "pin-tab", nextTab = "next-tab", previousTab = "previous-tab"
    case editAddress = "edit-address", copyAddress = "copy-address", back = "back", forward = "forward", reload = "reload"
    case addSplit = "add-split", nextSpace = "next-space", previousSpace = "previous-space", shortcuts = "shortcuts"
    case quickTab = "quick-tab"
    case paneLeft = "pane-left", paneRight = "pane-right", paneUp = "pane-up", paneDown = "pane-down"
    case movePaneLeft = "move-pane-left", movePaneRight = "move-pane-right", movePaneUp = "move-pane-up", movePaneDown = "move-pane-down"

    // What makes sense with no window: one is opened, and it's done there.
    static let opensWindow: Set<MarginMenuAction> = [.settings, .setUp, .importBrowser, .shortcuts, .newTab, .newPrivateWindow, .quickTab, .reopenTab]
    // What a private window does itself, and what's done in a normal one from there: it has none of it.
    static let inPrivate: Set<MarginMenuAction> = [.newTab, .newWindow, .newPrivateWindow, .closeTab, .closeWindow, .minimize, .toggleSidebar, .fullPage, .about, .nextTab, .previousTab, .editAddress, .copyAddress, .back, .forward, .reload]
    static let leavesPrivate: Set<MarginMenuAction> = [.settings, .setUp, .importBrowser, .shortcuts, .quickTab]
}

// What the menus go by as they open: what the window in front shows, and the spaces.
struct MarginMenuFacts {
    var isPrivate = false // a private window's: no pins, no splits, no spaces, nothing closed to open again
    var item = false, web = false, pinned = false // a tab is shown; a web page's; it's a pin
    var closes = false // there's something Close Tab closes: the tab shown, one on its way or with a card in its place, a preview
    var split = false // the tab shown is a split
    var closed: () -> Bool = { false } // a closed tab is there to open again
    var spaces: [String] = [], space: Int?

    // Whether an item has anything to act on; gray without.
    func can(_ action: MarginMenuAction) -> Bool {
        if isPrivate, !MarginMenuAction.inPrivate.contains(action), !MarginMenuAction.leavesPrivate.contains(action) { return false }
        switch action {
        case .back, .forward, .reload, .copyAddress: return web
        case .pinTab, .addSplit: return item
        case .closeTab: return closes
        case .paneLeft, .paneRight, .paneUp, .paneDown, .movePaneLeft, .movePaneRight, .movePaneUp, .movePaneDown: return split
        case .reopenTab: return closed()
        default: return true
        }
    }
}

// What each of Margin's own items does: a word to the window's page, a request of its source, or a window.
enum MarginWindowEffect: Equatable {
    case page(String) // JSON pushed into the page (marginApp.receive)
    case source(String) // asked of the window's source (MarginWindowSource.perform), for the window
    case settings // Margin's Settings, in the window
    case newWindow
    case newPrivateWindow // a private window of Margin's own (⇧⌘N)
    case closeWindow // the window closed as its close button closes it (MarginWindowController `closeByPerson`)
    case about
    case minimize // put away as its minimize button does (MarginWindowController `minimize`)
}

extension MarginMenuAction {
    var effect: MarginWindowEffect {
        switch self {
        case .settings: return .settings
        case .ask, .editTheme, .themeChanges: return Self.command(command?.rawValue ?? "")
        case .newTab: return .page(#"{"type":"command","name":"palette"}"#) // the palette, as ⌘T opens it
        case .toggleSidebar: return .page(#"{"type":"command","name":"toggle-sidebar"}"#)
        case .fullPage: return Self.command("full-page")
        case .closeTab: return .source("closeTab")
        case .newWindow: return .newWindow
        case .newPrivateWindow: return .newPrivateWindow
        case .closeWindow: return .closeWindow
        case .about: return .about
        case .minimize: return .minimize
        case .back: return .source("goBack")
        case .forward: return .source("goForward")
        case .reload: return .source("reload")
        case .shortcuts: return Self.command("keyboard-shortcuts")
        case .setUp: return Self.command("set-up")
        case .importBrowser: return Self.command("import-browser")
        case .reopenTab, .pinTab, .nextTab, .previousTab, .editAddress, .copyAddress, .addSplit, .nextSpace, .previousSpace, .quickTab,
             .paneLeft, .paneRight, .paneUp, .paneDown, .movePaneLeft, .movePaneRight, .movePaneUp, .movePaneDown: return Self.command(command?.rawValue ?? "")
        }
    }
    // (As the page is told the same key.)
    static func command(_ name: String) -> MarginWindowEffect { .page(#"{"type":"command","name":"\#(name)"}"#) }
    // ...its key held down on the menu's item: a repeat, as a held hot key's (margin-core shortcuts.rs `command_push`).
    static func held(_ command: String) -> String { command.dropLast() + #","repeat":true}"# }

    // The command whose key it is: Settings › Shortcuts can change it, or take it away. None: a key of its own (⌘W), or no key.
    var command: AppCommand? {
        switch self {
        case .newTab: return .palette
        case .newWindow: return .newWindow
        case .newPrivateWindow: return .newPrivateWindow
        case .toggleSidebar: return .toggleSidebar
        case .ask: return .askIntelligence
        case .editTheme: return .editTheme
        case .themeChanges: return .themeChanges
        case .reopenTab: return .reopenArchived
        case .pinTab: return .togglePin
        case .nextTab: return .nextTab
        case .previousTab: return .prevTab
        case .nextSpace: return .nextSpace
        case .previousSpace: return .prevSpace
        case .editAddress: return .focusAddress
        case .copyAddress: return .copyUrl
        case .addSplit: return .addSplit
        case .quickTab: return .littleArc
        case .paneLeft: return .focusPaneLeft
        case .paneRight: return .focusPaneRight
        case .paneUp: return .focusPaneUp
        case .paneDown: return .focusPaneDown
        case .movePaneLeft: return .movePaneLeft
        case .movePaneRight: return .movePaneRight
        case .movePaneUp: return .movePaneUp
        case .movePaneDown: return .movePaneDown
        case .closeTab, .closeWindow, .minimize, .fullPage, .about, .settings, .setUp, .importBrowser, .back, .forward, .reload, .shortcuts: return nil
        }
    }
}

// The menu items' target: each of Margin's own items says its action (`representedObject`).
final class MarginMenuTarget: NSObject, NSMenuItemValidation, NSMenuDelegate {
    var handle: (MarginMenuAction) -> Void = { _ in }
    var enabled: (MarginMenuAction) -> Bool = { _ in true }
    var facts: () -> MarginMenuFacts = { MarginMenuFacts() }
    var goes: (_ space: Int) -> Void = { _ in } // to the nth space
    var edits: (_ key: MarginMenu.EditKey) -> EditGoes = { _ in .own } // whose Edit's items are now

    // The Spaces menu has them by name, the one shown ticked, as they are when it opens. (Their keys, ⌃1 to 9, are held by
    // Margin itself: nothing is made for a key.)
    func menuNeedsUpdate(_ menu: NSMenu) {
        let now = facts()
        menu.items.filter { $0.action == #selector(goToSpace(_:)) || $0.tag == MarginMenu.spacesLine }.forEach(menu.removeItem)
        guard !now.spaces.isEmpty else { return }
        let line = NSMenuItem.separator()
        line.tag = MarginMenu.spacesLine
        menu.addItem(line)
        for (i, name) in now.spaces.enumerated() {
            let item = NSMenuItem(title: name, action: #selector(goToSpace(_:)), keyEquivalent: "")
            (item.target, item.tag, item.state) = (self, i + 1, i == now.space ? .on : .off)
            if let n = AppCommand(rawValue: "space-\(i + 1)") { MarginMenu.shows(n, on: item, of: keys) }
            menu.addItem(item)
        }
    }
    func menuHasKeyEquivalent(_ menu: NSMenu, for event: NSEvent, target: AutoreleasingUnsafeMutablePointer<AnyObject?>, action: UnsafeMutablePointer<Selector?>) -> Bool { false }
    @objc func goToSpace(_ sender: NSMenuItem) { goes(sender.tag) }
    var keys: [Combo: AppCommand] = ShortcutSet.bindings
    var settingsKey = true // ⌘, is Margin's now

    // Edit's items. A field of Margin's has them, or its own window with the keys (a sheet, the ask panel). Else the page or app
    // shown, which has no menu bar of its own: it gets the item's key, as if pressed. (With no target AppKit looked in Margin's
    // windows alone, and with a page in front none of them has the keys: every item was gray.)
    enum EditGoes {
        case own // AppKit's way: the window with the keys
        case field(NSResponder)
        case page(() -> Void) // its key sent there
    }
    @objc func undo(_ sender: Any?) { edit(#selector(MarginMenuTarget.undo(_:)), sender) }
    @objc func redo(_ sender: Any?) { edit(#selector(MarginMenuTarget.redo(_:)), sender) }
    @objc func cut(_ sender: Any?) { edit(#selector(NSText.cut(_:)), sender) }
    @objc func copy(_ sender: Any?) { edit(#selector(NSText.copy(_:)), sender) }
    @objc func paste(_ sender: Any?) { edit(#selector(NSText.paste(_:)), sender) }
    @objc func selectAll(_ sender: Any?) { edit(#selector(NSText.selectAll(_:)), sender) }
    private func edit(_ action: Selector, _ sender: Any?) {
        guard let key = MarginMenu.edits.first(where: { $0.action == action }) else { return }
        switch edits(key) {
        case .own: NSApp.sendAction(action, to: nil, from: sender)
        case .field(let field): field.tryToPerform(action, with: sender) // (up its window's own chain: its window's undo)
        case .page(let send): send()
        }
    }
    private func canEdit(_ key: MarginMenu.EditKey, _ item: NSMenuItem) -> Bool {
        guard case .own = edits(key) else { return true }
        // (Asked as AppKit asks it: of who would do it, by an item that isn't Margin's to answer for.)
        guard let to = NSApp.target(forAction: key.action, to: nil, from: item) as? NSObject, to !== self else { return false }
        let asked = NSMenuItem(title: item.title, action: key.action, keyEquivalent: "")
        if let to = to as? NSMenuItemValidation { return to.validateMenuItem(asked) }
        return (to as? NSUserInterfaceValidations)?.validateUserInterfaceItem(asked) ?? true
    }

    @objc func run(_ sender: NSMenuItem) {
        guard let action = (sender.representedObject as? String).flatMap(MarginMenuAction.init(rawValue:)) else { return }
        handle(action)
    }

    // Hide Margin and Hide Others by Margin's own way (on the Desktop: MarginWindows `hide`).
    private var hide: () -> Void = {}, hideOthers: () -> Void = {}
    func hides(_ menu: NSMenu, _ hide: @escaping () -> Void, others: @escaping () -> Void) {
        (self.hide, hideOthers) = (hide, others)
        for item in menu.items.first?.submenu?.items ?? [] {
            if item.action == #selector(NSApplication.hide(_:)) { (item.target, item.action) = (self, #selector(hideMargin)) }
            if item.action == #selector(NSApplication.hideOtherApplications(_:)) { (item.target, item.action) = (self, #selector(hideTheOthers)) }
        }
    }
    @objc private func hideMargin() { hide() }
    @objc private func hideTheOthers() { hideOthers() }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        if let key = MarginMenu.edits.first(where: { $0.action == item.action }) { return canEdit(key, item) }
        guard let action = (item.representedObject as? String).flatMap(MarginMenuAction.init(rawValue:)) else { return true }
        if action == .pinTab { item.title = facts().pinned ? "Unpin Tab" : "Pin Tab" }
        return enabled(action)
    }
}

enum MarginMenu {
    static let spacesLine = -1

    // Edit's items, each with its key.
    struct EditKey { let title: String, action: Selector, key: String, shift: Bool }
    static let edits = [
        EditKey(title: "Undo", action: #selector(MarginMenuTarget.undo(_:)), key: "z", shift: false),
        EditKey(title: "Redo", action: #selector(MarginMenuTarget.redo(_:)), key: "z", shift: true),
        EditKey(title: "Cut", action: #selector(NSText.cut(_:)), key: "x", shift: false),
        EditKey(title: "Copy", action: #selector(NSText.copy(_:)), key: "c", shift: false),
        EditKey(title: "Paste", action: #selector(NSText.paste(_:)), key: "v", shift: false),
        EditKey(title: "Select All", action: #selector(NSText.selectAll(_:)), key: "a", shift: false),
    ]

    // Every browser's own keys, over a page too. (One that a command was given before they were the menu's is that command's.)
    static let pageKeys: [MarginMenuAction: String] = [.back: "[", .forward: "]", .reload: "r"]

    // The keys Margin's items show: the ones it holds now (`bindings`: Settings › Shortcuts' own, over the defaults; over a page or
    // an app only what's held there). A command with none left shows none. `settings`: ⌘, is Margin's (over a page it's the browser's).
    static func setKeys(_ bindings: [Combo: AppCommand], settings: Bool = true, in bar: NSMenu, target: MarginMenuTarget) {
        (target.keys, target.settingsKey) = (bindings, settings)
        let given = Set(bindings.keys.compactMap { equivalent($0) }.filter { $0.mods == .command }.map(\.key))
        for item in items(of: bar) {
            guard let action = (item.representedObject as? String).flatMap(MarginMenuAction.init(rawValue:)) else { continue }
            if action == .settings { item.keyEquivalent = settings ? "," : "" }
            if let key = pageKeys[action] { item.keyEquivalent = given.contains(key) ? "" : key }
            if let command = action.command { shows(command, on: item, of: bindings) }
        }
    }
    // Every item, those in a menu's own menus too.
    static func items(of menu: NSMenu) -> [NSMenuItem] {
        var all: [NSMenuItem] = []
        for item in menu.items { all.append(item); if let own = item.submenu { all += items(of: own) } }
        return all
    }
    static func shows(_ command: AppCommand, on item: NSMenuItem, of bindings: [Combo: AppCommand]) {
        // (⌘T opens the command bar whatever other key it has.)
        let its = bindings.filter { $0.value == command }.keys.sorted { ($0.description != "⌘KeyT" ? 1 : 0, $0.description) < ($1.description != "⌘KeyT" ? 1 : 0, $1.description) }
        let key = its.lazy.compactMap { equivalent($0) }.first
        (item.keyEquivalent, item.keyEquivalentModifierMask) = (key?.key ?? "", key?.mods ?? [])
    }
    // A combination as a menu writes it. (The key's name is the core's, `shortcuts.rs` KEYS.)
    static func equivalent(_ combo: Combo) -> (key: String, mods: NSEvent.ModifierFlags)? {
        var mods: NSEvent.ModifierFlags = [], name = Substring(combo.description)
        let signs: [Character: NSEvent.ModifierFlags] = ["⌃": .control, "⌥": .option, "⇧": .shift, "⌘": .command]
        while let first = name.first, let mod = signs[first] { mods.insert(mod); name = name.dropFirst() }
        func function(_ code: Int) -> String { Unicode.Scalar(UInt32(code)).map { String(Character($0)) } ?? "" }
        if name.hasPrefix("Key") || name.hasPrefix("Digit"), let last = name.last { return (last.lowercased(), mods) }
        if name.hasPrefix("F"), let n = Int(name.dropFirst()) { return (function(NSF1FunctionKey + n - 1), mods) }
        let others = ["ArrowUp": function(NSUpArrowFunctionKey), "ArrowDown": function(NSDownArrowFunctionKey), "ArrowLeft": function(NSLeftArrowFunctionKey), "ArrowRight": function(NSRightArrowFunctionKey),
                      "Space": " ", "Enter": "\r", "Backquote": "`", "Minus": "-", "Equal": "=", "BracketLeft": "[", "BracketRight": "]", "Backslash": "\\", "Semicolon": ";", "Quote": "'", "Comma": ",", "Period": ".", "Slash": "/"]
        return others[String(name)].map { ($0, mods) }
    }

    // The whole menu bar: Margin's app menu, File, Edit (a field of the UI needs its keys), View, Tabs, Spaces, Window, Help
    // (whose search finds any of them). What has a command of Margin's shows its key (`setKeys`).
    // `fullScreenItem`: View › Enter Full Screen (⌃⌘F), and Window's Zoom; none while Margin is always full screen,
    // or on its own Desktop: its window there is nothing they could act on. Full Page then, under the same key.
    // Ask and the theme's two only where the app has them.
    static func build(target: MarginMenuTarget, appName: String = "Margin", fullScreenItem: Bool = true, features: Set<AppFeature> = AppFeature.here) -> NSMenu {
        let bar = NSMenu(title: "Main Menu")
        func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
            let m = NSMenu(title: title)
            for item in items { m.addItem(item) }
            let top = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            top.submenu = m
            bar.addItem(top)
            return m
        }
        func item(_ title: String, _ action: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
            i.keyEquivalentModifierMask = mods
            return i
        }
        func own(_ title: String, _ action: MarginMenuAction, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let i = item(title, #selector(MarginMenuTarget.run(_:)), key, mods)
            i.target = target
            i.representedObject = action.rawValue
            return i
        }
        let services = item("Services", nil)
        services.submenu = NSMenu(title: "Services")
        services.submenu?.identifier = NSUserInterfaceItemIdentifier("margin.services-menu")
        _ = menu(appName, [
            own("About \(appName)", .about),
            .separator(),
            own("Settings…", .settings, ","),
        ] + (features.contains(.firstStart) ? [own("Set Up \(appName)…", .setUp)] : []) + [
            .separator(),
            services,
            .separator(),
            item("Hide \(appName)", #selector(NSApplication.hide(_:)), "h"),
            item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            item("Show All", #selector(NSApplication.unhideAllApplications(_:))),
            .separator(),
            item("Quit \(appName)", #selector(NSApplication.terminate(_:)), "q"),
        ])
        _ = menu("File", [
            own("New Tab", .newTab),
            own("New Window", .newWindow),
            own("New Private Window", .newPrivateWindow),
            own("New Quick Tab", .quickTab),
            own("Reopen Closed Tab", .reopenTab),
        ] + (features.contains(.importing) ? [.separator(), own("Import from Another Browser…", .importBrowser)] : []) + [
            .separator(),
            own("Close Tab", .closeTab, "w"),
            // (Margin's own: AppKit's performClose found no window to send it to in full screen, the item never enabled.)
            own("Close Window", .closeWindow, "w", [.command, .shift]),
        ])
        var editing = edits.map { e in
            let i = item(e.title, e.action, e.key, e.shift ? [.command, .shift] : .command)
            i.target = target
            return i
        }
        editing.insert(.separator(), at: 2)
        _ = menu("Edit", editing)
        // (A split's panes, each way in a menu of its own.)
        func ways(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
            let top = item(title, nil)
            top.submenu = NSMenu(title: title)
            for item in items { top.submenu?.addItem(item) }
            return top
        }
        // (AppKit titles it Enter or Exit Full Screen as the key window is.)
        _ = menu("View", [own("Toggle Sidebar", .toggleSidebar),
                          own("Add Split View", .addSplit),
                          ways("Go to Pane", [own("Left", .paneLeft), own("Right", .paneRight), own("Above", .paneUp), own("Below", .paneDown)]),
                          ways("Move Pane", [own("Left", .movePaneLeft), own("Right", .movePaneRight), own("Up", .movePaneUp), own("Down", .movePaneDown)]),
                          .separator(),
                          own("Back", .back), own("Forward", .forward), own("Reload Page", .reload),
                          .separator()]
                 + (features.contains(.ask) ? [own("Ask", .ask)] : [])
                 + (features.contains(.themeChanges) ? [own("Edit Theme", .editTheme), own("Theme Changes", .themeChanges)] : [])
                 + [.separator(), fullScreenItem ? item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])
                    : own("Full Page", .fullPage, "f", [.command, .control])])
        _ = menu("Tabs", [
            own("Next Tab", .nextTab), own("Previous Tab", .previousTab),
            .separator(),
            own("Pin Tab", .pinTab),
            .separator(),
            own("Edit Address", .editAddress), own("Copy Address", .copyAddress),
        ])
        let spaces = menu("Spaces", [own("Next Space", .nextSpace), own("Previous Space", .previousSpace)])
        spaces.delegate = target
        let window = menu("Window", [
            // (Margin's own: AppKit's never enabled with Margin over the display, whose window can't go into the Dock.)
            own("Minimize", .minimize, "m"),
        ] + (fullScreenItem ? [
            item("Zoom", #selector(NSWindow.performZoom(_:))),
        ] : []) + [.separator(), item("Bring All to Front", #selector(NSApplication.arrangeInFront(_:)))])
        window.identifier = NSUserInterfaceItemIdentifier("margin.window-menu")
        let help = menu("Help", [own("Keyboard Shortcuts", .shortcuts)])
        help.identifier = NSUserInterfaceItemIdentifier("margin.help-menu")
        setKeys(target.keys, in: bar, target: target)
        return bar
    }

    // Margin's own item for an action (the tests, and the windows' check of what's enabled).
    static func item(_ action: MarginMenuAction, in bar: NSMenu) -> NSMenuItem? {
        items(of: bar).first { $0.representedObject as? String == action.rawValue }
    }
}

// What a hosted app's see-through parts show (Tirth, 2026-11-19: Notes', Weather's and WhatsApp's glass sidebars showed
// the yellow wallpaper macOS draws behind every window of a full-screen Space, its WindowManager's backdrop; "plain grey,
// like macOS"): a window of Margin's own behind them, opaque in the system's window background colour (light or dark as
// the Mac is), at the display's frame, below every normal window and above that backdrop. Margin's window's child, as
// its panel is, so it's in Margin's Space with it and moves with it; it takes no mouse, never the keys, isn't in the
// window cycle or the Window menu, and draws nothing of its own.
final class MarginBackdrop: NSWindow {
    // Above the backdrop macOS draws (WindowManager's, at about -2^31) and the desktop's icons' level, below every
    // normal window (a hosted app's are at 0).
    static let level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopIconWindow)) + 1)

    // `frame`: AppKit's (bottom left), its parent's.
    init(frame: NSRect) {
        super.init(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: true)
        isReleasedWhenClosed = false
        isOpaque = true
        backgroundColor = .windowBackgroundColor
        hasShadow = false
        ignoresMouseEvents = true
        isExcludedFromWindowsMenu = true
        animationBehavior = .none
        collectionBehavior = [.fullScreenAuxiliary, .ignoresCycle]
        level = Self.level
    }

    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }

    // The whole display, not only Margin's window (its full-screen area starts below the menu bar's band, 33 pt on Tirth's
    // display): a hosted app's toolbar reaches up into that band (Safari's at -11), under the see-through menu bar, and
    // its glass showed the wallpaper there (2026-11-19, the second look). A window with no display (a test's): its frame.
    static func frame(window: NSRect, screen: NSRect?) -> NSRect { screen ?? window }

    // Its layer as the window server has it, told its level once more if the first read isn't below the apps.
    func serverLayer(read: (Int) -> Int?) -> Int? {
        Self.layer(number: windowNumber, read: read) {
            // A child can inherit its parent's server layer while AppKit still
            // caches the requested level. Force a change entirely below normal.
            if self.level == Self.level { self.level = NSWindow.Level(rawValue: Self.level.rawValue + 1) }
            self.level = Self.level
        }
    }

    // `read` the window server's layer for `number`: negative is below every normal window; at or above 0, one
    // `reassert` of its level and read again (a second read with nothing keeps the first). nil: not on the window
    // server (no number yet, or not in its list), never taken as below the apps.
    static func layer(number: Int, read: (Int) -> Int?, reassert: () -> Void) -> Int? {
        guard number > 0, let first = read(number) else { return nil }
        guard first >= 0 else { return first }
        reassert()
        return read(number) ?? first
    }

    // What a read (`layer`) means for it. It's see-through (alpha 0, and it never takes the mouse) until a read says
    // below the apps, so an unverified backdrop never covers one. At or above them: taken out until a later sync reads
    // it below (a read during a Space change or right after its parent's level changed can still say its parent's
    // layer, 2026-12-16), and out for good only when that's the read `offAfter` times in a row.
    enum Verdict: Equatable { case below, unread, out, off }
    static let offAfter = 3
    static func verdict(layer: Int?, misses: Int) -> Verdict {
        guard let layer else { return .unread }
        if layer < 0 { return .below }
        return misses + 1 >= offAfter ? .off : .out
    }

    // Its alpha: its window's once a read said below the apps, see-through until then.
    static func alpha(below: Bool, window: CGFloat) -> CGFloat { below ? window : 0 }
}

// The window's ground, with the page area cut out of it (MarginWindowController: Margin's window is in front of what it
// hosts, DECISIONS.md "Margin's window in front of what it hosts"). While a hosted window is shown, the window's own
// background is clear and this view, under the web view, fills the ground everywhere but that window's bounds (`hole`,
// top left in the content, rounded where it meets the page card's corners): the hosted window shows through the theme's
// see-through page slot, the theme draws its frame and the card's corners over it, and whatever the theme leaves
// see-through outside the hole is the ground, never the Space's backdrop. One shape layer, drawn when it changes;
// hidden, with nothing drawn, while nothing shows through (the window's own background fills it then).
final class WindowGroundView: NSView {
    private(set) var color: NSColor?
    private(set) var hole: CGRect?
    private(set) var radii: [CGFloat] = []
    private(set) var draws = 0 // how many times it was drawn (the tests read it)
    private let shape = CAShapeLayer()
    // The app's own colours over the fill (AppColorFill.swift), where the fill is: nil until asked for, or not to be had.
    private var tones: (fill: AppColorFill, holder: CALayer, mask: CAShapeLayer, under: CAShapeLayer)?
    private var sides: AppColorFill?
    private(set) var toned: CGRect? // the window it carries on, from the top left; nil: the fill's plain colour

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer?.backgroundColor = .clear
        shape.fillRule = .evenOdd
        shape.actions = ["path": NSNull(), "fillColor": NSNull(), "bounds": NSNull(), "position": NSNull()]
        layer?.addSublayer(shape)
        isHidden = true
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override var isOpaque: Bool { false }
    override func hitTest(_ point: NSPoint) -> NSView? { nil } // (under the web view: never the one that takes an event)

    var isShown: Bool { !isHidden }

    // `radii`: the hole's corners (top-left, top-right, bottom-right, bottom-left), none where it's square.
    func show(color: NSColor, hole: CGRect, radii: [CGFloat]) {
        guard isHidden || color != self.color || hole != self.hole || radii != self.radii || !extras.isEmpty else { return }
        self.color = color
        self.hole = hole
        self.radii = radii
        extras = []
        isHidden = false
        draw()
    }

    // Several visible hosts (docs/PEEK-SPLIT.md §1): every one's hole, each with its corners (rounded only where they
    // meet the page card's); the first is `hole`, the others `extras`.
    struct Hole: Equatable { var rect: CGRect; var radii: [CGFloat] }
    private(set) var extras: [Hole] = []
    func show(color: NSColor, holes: [Hole]) {
        guard let first = holes.first else { return clear() }
        let rest = Array(holes.dropFirst())
        guard isHidden || color != self.color || first.rect != hole || first.radii != radii || rest != extras else { return }
        self.color = color
        hole = first.rect
        radii = first.radii
        extras = rest
        isHidden = false
        draw()
    }

    // The page around `window` in its own background colour (nil: the plain fill). `sizing`: its app is sizing it now.
    // `above`: only the strip above it, a page's title bar, in the colour of the page's top edge (and beside it, where it
    // doesn't reach the sides, in the page's own).
    // `but`: what lies over that window (a preview's card): none of its colours are read there.
    private var sizing = false, above = false, but: CGRect?
    func tone(_ window: CGRect?, sizing: Bool = false, above: Bool = false, but: CGRect? = nil) {
        guard window != toned || sizing != self.sizing || above != self.above || but != self.but || (window != nil && tones == nil) else { return }
        toned = window
        self.but = but
        self.sizing = sizing
        self.above = above
        defer { if !isHidden { draw() } }
        guard window != nil, AppColorFill.available else { tones?.holder.isHidden = true; return }
        if tones == nil, let fill = AppColorFill() {
            let holder = CALayer(), mask = CAShapeLayer(), under = CAShapeLayer()
            holder.masksToBounds = true
            for l in [mask, under] { l.fillRule = .evenOdd }
            for l in [holder, mask, under] { l.actions = ["path": NSNull(), "fillColor": NSNull(), "bounds": NSNull(), "position": NSNull(), "hidden": NSNull()] }
            holder.mask = mask
            holder.addSublayer(under)
            holder.addSublayer(fill.layer)
            layer?.addSublayer(holder)
            tones = (fill, holder, mask, under)
        }
    }
    private func drawTones(_ plain: CGColor?) {
        guard let tones else { return }
        guard let window = toned, !isHidden else { tones.holder.isHidden = true; return }
        tones.holder.isHidden = false
        tones.holder.frame = bounds
        tones.mask.frame = bounds
        tones.mask.path = shape.path
        // (The plain colour under them, within the same mask: were they ever not drawn, the page is that, never see-through.
        // Not where the window is: the colours are read there.)
        tones.under.frame = bounds
        tones.under.path = shape.path
        tones.under.fillColor = plain
        // (The layer's y from the bottom.)
        func up(_ r: CGRect) -> CGRect { CGRect(x: r.minX, y: bounds.height - r.maxY, width: r.width, height: r.height) }
        let over = but.map(up), up = up(window)
        tones.fill.show(frame: bounds, window: up, sizing: sizing, above: above, but: over)
        let short = above && (up.minX > 0.25 || up.maxX < bounds.width - 0.25 || up.minY > 0.25)
        if short, sides == nil, let more = AppColorFill() { sides = more; tones.holder.addSublayer(more.layer) }
        sides?.layer.isHidden = !short
        if short { sides?.show(frame: bounds, window: up, beside: true) }
    }

    // Nothing of it drawn there (from the top left): a preview's card lies over it.
    private(set) var cutOut: CGRect?
    func cut(_ r: CGRect?, radius: CGFloat = 0) {
        guard r != cutOut || (r != nil && layer?.mask?.frame != bounds) else { return }
        cutOut = r
        guard let r else { layer?.mask = nil; return }
        let mask = layer?.mask as? CAShapeLayer ?? CAShapeLayer(), path = CGMutablePath()
        mask.actions = ["path": NSNull(), "bounds": NSNull(), "position": NSNull()]
        mask.fillRule = .evenOdd
        mask.frame = bounds
        path.addRect(bounds)
        let open = CGRect(x: r.minX, y: bounds.height - r.maxY, width: r.width, height: r.height).intersection(bounds)
        if radius > 0, min(open.width, open.height) > 2 * radius { path.addRoundedRect(in: open, cornerWidth: radius, cornerHeight: radius) } else if !open.isEmpty { path.addRect(open) }
        mask.path = path
        layer?.mask = mask
    }

    func clear() {
        cut(nil)
        guard !isHidden else { return }
        isHidden = true
        toned = nil
        tones?.holder.isHidden = true
        color = nil
        hole = nil
        radii = []
        extras = []
        shape.path = nil
    }

    override func layout() {
        super.layout()
        if !isHidden { draw() }
    }

    // The hole's outline from the top left (y down), each corner its own radius.
    static func outline(_ rect: CGRect, radii: [CGFloat]) -> CGPath {
        let limit = min(rect.width, rect.height) / 2
        let r = (0..<4).map { i in min(max(0, i < radii.count ? radii[i] : 0), limit) }
        let p = CGMutablePath()
        p.move(to: CGPoint(x: rect.minX + r[0], y: rect.minY))
        p.addLine(to: CGPoint(x: rect.maxX - r[1], y: rect.minY))
        if r[1] > 0 { p.addArc(tangent1End: CGPoint(x: rect.maxX, y: rect.minY), tangent2End: CGPoint(x: rect.maxX, y: rect.minY + r[1]), radius: r[1]) }
        p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - r[2]))
        if r[2] > 0 { p.addArc(tangent1End: CGPoint(x: rect.maxX, y: rect.maxY), tangent2End: CGPoint(x: rect.maxX - r[2], y: rect.maxY), radius: r[2]) }
        p.addLine(to: CGPoint(x: rect.minX + r[3], y: rect.maxY))
        if r[3] > 0 { p.addArc(tangent1End: CGPoint(x: rect.minX, y: rect.maxY), tangent2End: CGPoint(x: rect.minX, y: rect.maxY - r[3]), radius: r[3]) }
        p.addLine(to: CGPoint(x: rect.minX, y: rect.minY + r[0]))
        if r[0] > 0 { p.addArc(tangent1End: CGPoint(x: rect.minX, y: rect.minY), tangent2End: CGPoint(x: rect.minX + r[0], y: rect.minY), radius: r[0]) }
        p.closeSubpath()
        return p
    }

    // The whole view filled, less the hole (even-odd): the hole from the top left, the layer's own y from the bottom.
    private func draw() {
        shape.frame = bounds
        let path = CGMutablePath()
        path.addRect(bounds)
        if let hole = hole?.intersection(bounds), !hole.isNull, hole.width > 0, hole.height > 0 {
            var flip = CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: bounds.height)
            if let outline = Self.outline(hole, radii: hole == self.hole ? radii : []).copy(using: &flip) { path.addPath(outline) }
        }
        for e in extras {
            let r = e.rect.intersection(bounds)
            guard !r.isNull, r.width > 0, r.height > 0 else { continue }
            var flip = CGAffineTransform(a: 1, b: 0, c: 0, d: -1, tx: 0, ty: bounds.height)
            if let outline = Self.outline(r, radii: r == e.rect ? e.radii : []).copy(using: &flip) { path.addPath(outline) }
        }
        shape.path = path
        // (Resolved for the window's appearance: a dynamic colour's cgColor is the current appearance's.)
        var resolved = color?.cgColor
        (window?.effectiveAppearance ?? effectiveAppearance).performAsCurrentDrawingAppearance { resolved = color?.cgColor }
        // (With the app's own colours it's drawn under them, in their mask: two masks would show as a line round the hole's
        // softened corners.)
        shape.fillColor = toned != nil && AppColorFill.available ? .clear : resolved
        draws += 1
        drawTones(resolved)
    }

    // Whether a point of the content (top left) is the ground's (the tests read it).
    func fills(_ p: CGPoint) -> Bool {
        guard !isHidden, bounds.contains(p), cutOut?.contains(p) != true else { return false }
        guard let hole else { return true }
        if extras.contains(where: { Self.outline($0.rect, radii: $0.radii).contains(p) }) { return false }
        return !Self.outline(hole, radii: radii).contains(p)
    }
}

// The colours the page says it draws around the page card's corners (host-app.ts cornerFill, reported with the layout
// as `fills`): the ground under the page area is the colour most of them have (the theme's frame). The rules are the
// core's (core/page/fill.rs); here the colours as AppKit's.
enum PageFill {
    // The colour most of the corners have (the theme's frame; a sharp shadow at one corner aside), the first on a tie.
    static func common(_ colors: [NSColor]) -> NSColor? {
        let list = colors.map { c -> MarginRgba in
            let s = c.usingColorSpace(.sRGB) ?? c
            return MarginRgba(r: Double(s.redComponent), g: Double(s.greenComponent), b: Double(s.blueComponent), a: Double(s.alphaComponent))
        }
        var out = MarginRgba()
        guard list.withUnsafeBufferPointer({ margin_page_fill_common($0.baseAddress, $0.count, &out) }) else { return nil }
        return colors[list.firstIndex { $0.r == out.r && $0.g == out.g && $0.b == out.b && $0.a == out.a } ?? 0]
    }

    // A CSS colour as the page computes it ("rgb(r, g, b)", "rgba(r, g, b, a)", or "color(srgb r g b / a)"); nil: none
    // read (or see-through).
    static func color(_ css: String) -> NSColor? {
        var out = MarginRgba()
        return withText(css) { t, n, _ in margin_page_fill_color(t, n, &out) } ? NSColor(out) : nil
    }
}

// Margin's window in front of what it hosts (decided 2026-11-17): how it's kept there. `level`: a window level one
// above normal (below floating: a hosted app's panels, pop-up menus and tooltips still come above it), which the window
// server holds whatever app is active or clicked. `order`: at the normal level, ordered right above the hosted window
// and ordered there again whenever something could have raised that window (an app activated, a press); the way the
// overlay over a browser's window was kept (v0.1.0), for a Mac whose full-screen window doesn't hold a raised level.
enum FrontMechanism: String {
    case level, order
    static let key = "MarginFront" // (UserDefaults: `level` or `order`; unset: level, order if the server doesn't hold it)
    static let raised = NSWindow.Level(rawValue: NSWindow.Level.normal.rawValue + 1)
    static let new = NSWindow.Level(rawValue: raised.rawValue + 1) // a new window's, over the ones there (MarginWindowController `isNew`)
}

extension NSWindow {
    /// A file panel of Margin's about to open, or its About window: above its window, which is raised over the app it hosts
    /// (`FrontMechanism.raised`; at the normal level the panel opened behind it, unseen, 2026-12-27), on the Space shown.
    func overMargin() {
        level = .modalPanel
        collectionBehavior = [.fullScreenAuxiliary, .moveToActiveSpace]
    }
}
