// Margin's full-screen look on an ordinary Desktop: its window over the display's full-screen area, a black band beside the
// camera above it, the Dock out of the way while that window is on the Desktop shown (at the screen's edge
// too: DockEdge.swift), the menu bar while Margin or an app it holds is in front. No full-screen Space.
// A display with no camera has no band: Margin goes up to its very top, and the menu bar is out of sight on that Desktop (`BarAway`).

import AppKit
import ImageIO

final class DesktopLook {
    nonisolated static let held = "MarginDockHeld" // the Dock's own hiding switched on by Margin: put back at the next start if a run ended without it
    private let get: (() -> DarwinBoolean)?
    private let set: ((DarwinBoolean) -> Void)?
    private(set) var on = false // the look is up (a window of Margin's is in it)
    private(set) var away = false // another app is in front
    private(set) var changes = 0
    var ours: (pid_t) -> Bool = { $0 == ProcessInfo.processInfo.processIdentifier }
    var changed: () -> Void = {}
    var raiseShown: () -> Void = {}
    var displaysChanged: () -> Void = {}
    var marginFront: () -> Bool = { false } // by the window server: the workspace's word can be a few ms late
    var comeBack: () -> Void = {} // raised, with the keys: Margin's Dock icon clicked, or ⌘Tab
    var heldFront: () -> Bool = { false } // an app Margin holds is the front one, by the window server
    var bringsFront: () -> Bool = { false } // ...by Margin's own doing just now, not a click on it
    // Whether that app hides the others now: its own menus were up until just now, or ⌥ is held (its Dock icon's menu says Hide
    // Others then; ⌥⌘H over it is Margin's).
    private var menusAt = -10.0
    func hidesOthers() -> Bool {
        heldFront() && (ownMenus && lifted || ProcessInfo.processInfo.systemUptime - menusAt < 1 || CGEventSource.flagsState(.combinedSessionState).contains(.maskAlternate))
    }
    var turnOn: ([Int]) -> Void = { _ in } // macOS's ⌘` came to the end of the windows here (their order before it): on to the first again
    var atFilm: () -> Bool = { false } // what's shown is in a full screen of its own: its keys are there (HostEngine `leavesFull`)
    var takeFront: () -> Void = {} // Margin the front app, no window raised
    var keysBack: () -> Void = {} // to the app shown, unless something of Margin's wants them

    init() {
        let (real, change) = Self.calls()
        get = real.map { f in { f() } } ?? (PublicOnly.on ? { DarwinBoolean(PublicDock.hidden) } : nil)
        set = change.map { f in { f($0) } } ?? (PublicOnly.on ? { PublicDock.hide($0.boolValue) } : nil)
        // (A run that ended without giving it back: still held for this one, given back if its look doesn't come up.)
        if UserDefaults.standard.bool(forKey: Self.held) { DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in self?.dock() } }
    }

    fileprivate nonisolated static func calls() -> (get: (@convention(c) () -> DarwinBoolean)?, set: (@convention(c) (DarwinBoolean) -> Void)?) {
        let lib = PublicOnly.on ? nil : dlopen("/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices", RTLD_LAZY)
        return (lib.flatMap { privateSymbol("CoreDockGetAutoHideEnabled", in: $0) }.map { unsafeBitCast($0, to: (@convention(c) () -> DarwinBoolean).self) },
                lib.flatMap { privateSymbol("CoreDockSetAutoHideEnabled", in: $0) }.map { unsafeBitCast($0, to: (@convention(c) (DarwinBoolean) -> Void).self) })
    }

    func enter() { (on, here) = (true, true); apply() }
    func leave() { on = false; drop(); menuBar.allBack(); apply() }
    // Margin's window on the Space shown, or another Space (another app's full screen, another Desktop): the Dock back there.
    private(set) var here = true
    let stage = StageStay()
    let edge = DockEdgeTap()
    var swipe: SwipeTap?
    var stays: (Bool) -> Void = { _ in }
    func onSpace(_ shown: Bool) {
        if shown { coming = false } else { nearDock() }
        guard shown != here else { if !shown { stays(false) }; return dock() } // (in another app's full screen the Dock takes no such ask: asked again at the next Space)
        here = shown
        if !shown { drop() }
        apply()
        stays(shown)
        floats(shown, small())
    }
    // Its Desktop slides into view, a swipe there just begun: the Dock goes as the slide does, not 0.7 s later over Margin. Out of
    // view again, the swipe given up: back.
    private var coming = false
    func comesInView(_ seen: Bool) {
        guard on, !here, seen != coming else { return }
        coming = seen
        dock()
    }
    var floats: (_ shown: Bool, _ small: Bool) -> Void = { _, _ in } // (`MarginWindowController.floats`)
    // A small window for a link is open where the person is, or on its way there (QuickBar.swift).
    var small: () -> Bool = { false } { didSet { smallChanged() } }
    private var hadSmall = false
    func smallChanged() {
        guard small() != hadSmall else { return }
        hadSmall.toggle()
        floats(here, hadSmall)
    }

    // Whose turn it is, from the front app: the system's own panels (Spotlight, the Dock, a lock) change nothing.
    static let system: Set<String> = ["com.apple.dock", "com.apple.loginwindow", "com.apple.controlcenter", "com.apple.notificationcenterui", "com.apple.Spotlight", "com.apple.WindowManager", "com.apple.systemuiserver", "com.apple.UserNotificationCenter"]
    func front(_ app: NSRunningApplication?) {
        guard let app, !Self.system.contains(app.bundleIdentifier ?? "") else { return }
        nearDock()
        let pid = app.processIdentifier, regular = app.activationPolicy == .regular
        let next = !ours(pid), menus = !next && pid != Self.own && regular
        // (Its windows on another Space: the display is on its way there, and all here stays as it is, the strip over the
        // menu bar too. One it opens here later is looked for.)
        let bar = next && regular && here && hasWindow(pid)
        lookings += 1
        // (With another display its window in front can go from one to the other, and nothing says so.)
        if next, regular, here, !bar || NSScreen.screens.count > 1 { lookAgain(app, lookings) }
        guard next != away || bar != barAway || menus != ownMenus else { return }
        ownMenus = menus
        barAway = bar
        if barAway, !(noBand && ownDesktop()) { drop() }
        if next != away {
            away = next
            changes += 1
            Diagnostics.note("desktop: \(away ? "\(app.bundleIdentifier ?? "an app") in front" : "Margin in front")")
        }
        changed()
    }

    private var lookings = 0
    private func lookAgain(_ app: NSRunningApplication, _ mine: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in if let self, mine == lookings, here, away { front(app) } }
    }
    // (On Margin's display, the one it has in front: with separate Spaces, macOS's default, each has a menu bar of its own, and
    // an app at work on another one has its menus there, another window of its behind Margin's base or not. The strip went,
    // and the menu bar lay over Margin all the while. A click says so before the window clicked is raised: that one then.)
    var home: () -> CGRect? = { nil } // Margin's display, top left
    private func hasWindow(_ pid: pid_t) -> Bool {
        let its = (CGWindowSource().onScreen() ?? []).filter { $0.pid == pid && $0.isWindow }
        guard NSScreen.screensHaveSeparateSpaces, NSScreen.screens.count > 1, let home = home() else { return !its.isEmpty }
        let at = PointerWatch.location, clicked = home.contains(at) ? nil : its.first { $0.bounds.contains(at) }
        return (clicked ?? its.first)?.bounds.intersects(home) == true
    }

    // The menu bar, as in full screen: out of sight under the band, black as beside the camera, and there while the pointer
    // is at the top. The menus then are the app's own when it has some (a Dock icon). Else they're Margin's, whose bar macOS
    // leaves up while such an app is in front: the app keeps its keys. After another app's bar Margin has to come in front
    // for its own, for as long, and the keys go back to the app shown after.
    // (Never macOS's own hiding of it where there's a band: as it slides the bar in, it makes the bar's owner, Margin, the
    // front app, and the page loses its keys, 2026-12-23. Nor a claim of the bar: ~300 ms, the keys lost meanwhile.)
    private static let own = ProcessInfo.processInfo.processIdentifier
    private(set) var hovering = false // the pointer at the top, or something open that came from there
    private(set) var lifted = false // the band out of the bar's way
    private var took = false // Margin in front for its menus
    private(set) var ownMenus = false // the front app's, one Margin holds with a Dock icon
    private(set) var barAway = false // another app's bar (one with no Dock icon has none: a launcher's panel over Margin)
    var covers: Bool { on && here && !barAway && !lifted }
    // With no band: the bar is out of sight whichever Desktop is shown, each has its own. On Margin's own it is with another app in
    // front too, as in full screen: that one's menus come down at the top edge. On the person's, that app has it as ever.
    let menuBar = BarAway()
    var ownDesktop: () -> Bool = { false }
    func hidesBar(over display: CGRect) -> Bool { on && !(lifted && place.intersects(display)) && (!barAway || ownDesktop()) }
    // Down over Margin's window then: what's pressed or pointed at in there is the bar's (top left).
    var barDown: CGRect? { lifted && noBand ? CGRect(x: place.minX, y: place.minY, width: place.width, height: band) : nil }
    private var noBand = false
    var barChanged: () -> Void = {}
    var tracking: () -> Bool = { false } // a menu of Margin's open
    // What's seen behind the bar then. An ordinary window that reaches into it by a point, one drawn see-through too, has macOS
    // 27.3 lay its own copy of the wallpaper there, over any window under the bar (faded in over 0.6 s; every level tried): and
    // a page's title bar is right behind it (PageLift). So Margin's own bar has the look it has in an app's full screen, black
    // or white with nothing behind it. An app's own bar can't be told to: the pages waiting behind that app go out of its way
    // (`clearsBar`). As the pointer arrives, so both are done by the time the band goes.
    var plain: (Bool) -> Void = { on in if let look = DesktopLook.look { look.0(NSMenu.self, look.1, ObjCBool(on)) } }
    var clearsBar: () -> Void = {}
    private var isPlain = false
    private func setPlain(_ on: Bool) {
        guard on != isPlain else { return }
        isPlain = on
        plain(on)
    }
    private nonisolated static let look: (@convention(c) (AnyClass, Selector, ObjCBool) -> Void, Selector)? = {
        let selector = NSSelectorFromString("_agent_setUseFullScreenAppearanceOnUserSpace:")
        guard !PublicOnly.on, !PrivateCalls.inTests, let its = class_getClassMethod(NSMenu.self, selector),
              method_getTypeEncoding(its).map({ String(cString: $0) })?.hasPrefix("v") == true, method_getNumberOfArguments(its) == 3 else { return nil }
        return (unsafeBitCast(method_getImplementation(its), to: (@convention(c) (AnyClass, Selector, ObjCBool) -> Void).self), selector)
    }()
    private var there: Set<Int> = [] // the windows on the screen as the pointer came
    private var openRead = (at: 0.0, open: false)
    // Something open that came from the bar: an app's menu, Control Center, a status item's panel (read every 50 ms at most).
    private func opened() -> Bool {
        let now = ProcessInfo.processInfo.systemUptime
        if now - openRead.at > 0.05 {
            openRead = (now, (CGWindowSource().onScreen() ?? []).contains { !there.contains($0.number) && $0.layer > 0 && $0.pid != Self.own && $0.bounds.height > 40 && $0.bounds.minY < place.minY + band + 30 && $0.bounds.intersects(place) })
        }
        return openRead.open
    }
    private var place = CGRect.zero, band: CGFloat = 0
    private var watch: Timer?, quiet = 0
    // (With no band Margin's own buttons are right under the bar: it goes as soon as the pointer is down there.)
    private var atTop: Bool {
        let p = PointerWatch.location
        return p.x >= place.minX && p.x <= place.maxX && p.y >= place.minY && p.y <= place.minY + band + (noBand ? 6 : 24)
    }
    // The pointer moved, Margin's display given (top left, points) and what its camera takes of it. `bar`: with no band, how high
    // the menu bar is, out of sight by itself (0: there's a band, or the person has it hide).
    func pointer(_ at: CGPoint, in screen: CGRect, band height: CGFloat, bar: CGFloat = 0) {
        guard on, here, !barAway || bar > 0 && ownDesktop() else { return }
        if !hovering {
            guard Self.arrives(at, in: screen, band: height, bar: bar, above: { p in NSScreen.screens.contains { ScreenGeometry.appKitRect($0.frame).contains(p) } }) else { return }
            (hovering, place, band, quiet, noBand) = (true, screen, max(height, bar), 0, bar > 0)
            arrivals += 1
            // (With no band Margin's own window lies under the bar, whatever the pages do: nothing to put out of its way.)
            if !ownMenus { setPlain(true) } else if !noBand { clearsBar() }
            let mine = arrivals
            // (Stays a moment first, as for macOS's own: one on its way past changes nothing.)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) { [weak self] in if let self, hovering, arrivals == mine { atTop ? reveal() : drop() } }
        } else if !atTop, NSEvent.pressedMouseButtons == 0, !tracking(), !opened() {
            end()
        }
    }
    // (Another display right above: nothing stops the pointer at this one's edge, a point high, and the menu bar was out of
    // reach. The whole strip is the top there, with no band a few points: what's below is Margin's.)
    static func arrives(_ at: CGPoint, in screen: CGRect, band: CGFloat, bar: CGFloat, above: (CGPoint) -> Bool) -> Bool {
        guard at.x >= screen.minX, at.x <= screen.maxX, at.y >= screen.minY, at.y <= screen.minY + max(1, bar > 0 ? 4 : band) else { return false }
        return at.y <= screen.minY + 1 || above(CGPoint(x: at.x, y: screen.minY - 1))
    }
    private var arrivals = 0
    private func reveal() {
        there = Set((CGWindowSource().onScreen() ?? []).map(\.number))
        openRead = (0, false)
        if ownMenus || away || barIsMargins { lift() } else { took = true; takeFront(); liftOnceMargins(until: Date() + 0.4) }
        watch?.invalidate()
        watch = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.look() } }
    }
    // (No move comes while a menu is open, nor as one closes with the pointer still.)
    private func look() {
        quiet = atTop || NSEvent.pressedMouseButtons != 0 || tracking() || opened() ? 0 : quiet + 1
        if quiet >= 2 { end() }
    }
    private var barIsMargins: Bool { NSWorkspace.shared.menuBarOwningApplication?.processIdentifier == Self.own }
    // (The bar uncovered before it's Margin's showed the menus of the app before.)
    private func liftOnceMargins(until: Date) {
        guard hovering, !lifted else { return }
        if barIsMargins || Date() > until { return lift() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.008) { [weak self] in self?.liftOnceMargins(until: until) }
    }
    private func lift() {
        if !ownMenus { setPlain(true) }
        lifted = true
        barChanged()
    }
    private func end() {
        let was = lifted || took
        drop()
        if was { keysBack() } // (a menu of Margin's may have made it the front app too)
    }
    private func drop() {
        watch?.invalidate()
        watch = nil
        guard hovering else { return }
        let was = lifted
        if was, ownMenus { menusAt = ProcessInfo.processInfo.systemUptime }
        (hovering, lifted, took) = (false, false, false)
        if was { barChanged() }
        // (Once the band is over it again.)
        DispatchQueue.main.asyncAfter(deadline: .now() + (was ? 0.3 : 0)) { [weak self] in if let self, !hovering { setPlain(false) } }
    }

    // (The same whichever app is in front: the Dock coming back at each change made macOS cut the apps' windows to the
    // height above it as they came in front again, 2026-12-22.)
    private func apply() {
        dock()
        if !(on && here) { edge.letGo() }
        bar(since: ProcessInfo.processInfo.systemUptime)
    }
    // The menu bar out of the way, once the Dock has given up its strip. Asked for both at once, the Dock said it hides and
    // kept the strip until it was next laid out: every window sized while its app wasn't in front was cut to the height
    // above it (Safari's pages 82 pt short, their title bars in view, 2026-12-23).
    private var barring = 0
    // False while the Dock still keeps its strip, on its way out.
    var clear: Bool { !(on && here) || NSApp.presentationOptions.contains(.autoHideDock) }
    private func bar(since: Double) {
        barring += 1
        let mine = barring, wanted = on && here, been = ProcessInfo.processInfo.systemUptime - since
        if wanted, been < 0.6, strip() > 4 {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.008) { [weak self] in if self?.barring == mine { self?.bar(since: since) } }
            return
        }
        if wanted, been > 0.02 { Diagnostics.note("desktop: the Dock's strip \(strip() > 4 ? "still kept" : "given up") after \(Int(been * 1000)) ms") }
        let options: NSApplication.PresentationOptions = wanted ? [.autoHideDock] : []
        if NSApp.presentationOptions != options { NSApp.presentationOptions = options }
    }
    // What macOS keeps clear for the Dock now, on whichever side it is (0 once it's out of the way). True only while the
    // full-screen look isn't asked for: macOS leaves it out of the app's own reads then.
    private func strip() -> CGFloat {
        NSScreen.screens.map { s in max(s.visibleFrame.minX - s.frame.minX, s.frame.maxX - s.visibleFrame.maxX, s.visibleFrame.minY - s.frame.minY) }.max() ?? 0
    }
    // The Dock's own hiding, as it should be now. The note that it's Margin's doing goes only once the Dock is seen back:
    // asked as another app went full screen, the Dock took no notice, the note was gone and it stayed hidden after
    // Margin quit (2026-12-23). So asked again until it's so, and its hiding is taken for the person's own only when
    // there's no such note.
    private var asking = 0
    var beforeDock: () async -> Void = {} // what's still to be done on Margin's Desktop before the Dock is back (`HostEngine.madeMain`)
    // The Dock is asked off the main thread: with macOS's Dock hung (a display just gone, 2026-12-24) each of its two calls takes
    // 6 s to give up, and Margin's window waited for both as it opened. (Its public stand-ins need the main thread.)
    private static let line = DispatchQueue(label: "margin.dock", qos: .userInteractive)
    private struct Calls: @unchecked Sendable { let get: () -> DarwinBoolean, set: (DarwinBoolean) -> Void }
    private func asks(_ calls: Calls, then: @escaping @MainActor (Bool) -> Void) {
        if PublicOnly.on { return then(calls.get().boolValue) }
        Self.line.async { let hidden = calls.get().boolValue; DispatchQueue.main.async { MainActor.assumeIsolated { then(hidden) } } }
    }
    // Once the Dock answers, if it hung until now (a minute at most).
    func afterHang(_ then: @escaping @MainActor () -> Void, hung: Bool = false, since: Double = ProcessInfo.processInfo.systemUptime) {
        guard let get, let set, !PublicOnly.on else { return }
        let from = ProcessInfo.processInfo.systemUptime
        asks(Calls(get: get, set: set)) { [weak self] _ in
            let now = ProcessInfo.processInfo.systemUptime
            guard now - from > 0.5 else {
                // (macOS's own way to another Space waited too, and goes first: the two at once left the person in the app they came from.)
                if hung { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { then() } }
                return
            }
            if now - since < 60 { self?.afterHang(then, hung: true, since: since) }
        }
    }
    private func dock(tries: Int = 12) {
        guard let get, let set else { return }
        asking += 1
        let mine = asking, calls = Calls(get: get, set: set)
        asks(calls) { [weak self] hidden in if let self, asking == mine { dock(hidden, calls, tries: tries) } }
    }
    private func dock(_ hidden: Bool, _ calls: Calls, tries: Int) {
        let mine = asking, wanted = on && (here || coming), held = UserDefaults.standard.bool(forKey: Self.held)
        func set(_ hides: Bool) { if PublicOnly.on { calls.set(DarwinBoolean(hides)) } else { Self.line.async { calls.set(DarwinBoolean(hides)) } } }
        if tries == 12 {
            if wanted { looksForDock(calls) } else { forgetsPointer(after: 0.1) }
            if on, !wanted, hidden {
                Task { await beforeDock(); if asking == mine { dock(tries: 11) } }
                return
            }
        }
        if wanted {
            guard !hidden || held else { return } // (the person's own)
            if !held { UserDefaults.standard.set(true, forKey: Self.held) }
            DockKeeper.start()
            guard !hidden else { return }
            set(true)
        } else {
            guard held else { return }
            guard hidden else { return UserDefaults.standard.removeObject(forKey: Self.held) }
            set(false)
        }
        guard tries > 0 else { return Diagnostics.warn("desktop: the Dock didn't \(wanted ? "hide" : "come back")") }
        DispatchQueue.main.asyncAfter(deadline: .now() + (tries > 6 ? 0.08 : 0.5)) { [weak self] in if self?.asking == mine { self?.dock(tries: tries - 1) } }
    }
    // The Dock up at the screen's edge with the pointer in it as another Desktop came (one of its icons clicked, or a swipe): macOS
    // takes it away with this Desktop, never hears that the pointer left it, and keeps it up over Margin the next time, until the
    // pointer has been there and gone again (2026-12-24). It forgets the pointer as its list loses the keyboard's focus: given
    // that and gone again in one step, by Accessibility.
    private var usedDock = -10.0
    func nearDock() {
        guard on, here else { return }
        let at = PointerWatch.location
        guard let s = NSScreen.screens.map({ ScreenGeometry.appKitRect($0.frame) }).first(where: { $0.insetBy(dx: -1, dy: -1).contains(at) }) else { return }
        if min(s.maxY - at.y, at.x - s.minX, s.maxX - at.x) < 150 { usedDock = ProcessInfo.processInfo.systemUptime }
    }
    private func forgetsPointer(after wait: Double) {
        guard ProcessInfo.processInfo.systemUptime - usedDock < 3 else { return }
        usedDock = -10
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in if let self, !here { DockList.forgetsPointer(ifUp: false) } }
    }
    // Still up a while after it was to go, and nobody at it.
    private func looksForDock(_ calls: Calls) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in
            if let self, on, here { asks(calls) { [weak self] hidden in if hidden, self?.here == true { DockList.forgetsPointer(ifUp: true) } } }
        }
    }
    // Quitting: back before the app goes, however long the rest took.
    func giveBackNow() {
        on = false
        menuBar.allBack()
        edge.letGo()
        // (What was asked just before goes first: a hiding still in the line came after this, and the Dock stayed hidden once
        // Margin was gone, 2026-12-24.)
        if !PublicOnly.on { Self.line.sync {} }
        let until = Date() + 1
        while UserDefaults.standard.bool(forKey: Self.held), let get, let set {
            guard get().boolValue else { return UserDefaults.standard.removeObject(forKey: Self.held) }
            guard Date() < until else { return }
            set(false)
            usleep(30000)
        }
    }

    // It keeps its place: macOS moves a window as what it keeps clear for the Dock and the menu bar changes (this one down
    // across the page as the Dock went, 2026-12-23); put back in the same moment.
    // Black, as beside the camera in any app's own full screen, till the menu bar comes down (2026-12-24; Margin's ground
    // went on up to the display's top before). The menu bar, out of sight under it, throws its shadow past it (6 points, seen on
    // 27.3): over the window's first points the window's own ground lies, as the page says it is there (`show`,
    // ui/top-ground.ts), fading out.
    final class Band: NSPanel {
        let place: NSRect, camera: CGFloat // (what the camera takes: its own height)
        let height: CGFloat, below: CGFloat // what's above Margin's window, and what it reaches over it
        private let black = CALayer(), ground = CALayer(), edge = CAGradientLayer()
        private var textures: [(key: String, layer: CALayer)] = []
        private var moves: NSObjectProtocol?
        init(_ strip: NSRect) {
            camera = strip.height
            // (Whole points, `top` sees to it: given half a one, this window was put lower, the wallpaper in the display's
            // top row.)
            height = strip.height
            below = 8
            let all = height + below
            place = NSRect(x: strip.minX, y: strip.maxY - all, width: strip.width, height: all)
            super.init(contentRect: place, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
            isOpaque = false
            backgroundColor = .clear
            contentView?.wantsLayer = true
            let whole = CGRect(origin: .zero, size: place.size)
            for l in [black, ground, edge] { l.actions = AppColorSheet.still }
            black.frame = CGRect(x: 0, y: place.height - camera, width: place.width, height: camera)
            black.backgroundColor = .black
            ground.frame = whole
            ground.masksToBounds = true
            ground.magnificationFilter = .linear
            ground.isHidden = true
            edge.frame = whole
            edge.colors = [CGColor(gray: 0, alpha: 0), CGColor(gray: 0, alpha: 1)]
            (edge.startPoint, edge.endPoint) = (CGPoint(x: 0.5, y: 0), CGPoint(x: 0.5, y: 0.5 * below / place.height))
            for l in [ground, black] { contentView?.layer?.addSublayer(l) }
            moves = NotificationCenter.default.addObserver(forName: NSWindow.didMoveNotification, object: self, queue: nil) { [weak self] _ in MainActor.assumeIsolated { self?.stay() } }
        }
        deinit { if let moves { NotificationCenter.default.removeObserver(moves) } }
        override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect } // (AppKit's keeps it under the menu bar)
        func stay() { if frame != place { setFrame(place, display: true) } }

        // What the page says is in it: `cols` × `rows` colours from its top left, `textures` over them, over `below`
        // points of the window (or none: its page card starts there). Nil: none, the black alone.
        struct Look {
            var cols: Int, rows: Int, colors: [UInt8], below: CGFloat, fade: Double
            var textures: [(key: String, url: String, side: CGFloat, opacity: Float)]
            init?(_ body: JSONObject) {
                func number(_ v: Any?) -> Double? { (v as? NSNumber).map(\.doubleValue).flatMap { $0.isFinite ? $0 : nil } }
                guard let c = number(body["cols"]), let r = number(body["rows"]), (1...256).contains(c), (1...16).contains(r),
                      let all = body["colors"] as? [NSNumber], all.count == Int(c) * Int(r) * 3 else { return nil }
                (cols, rows) = (Int(c), Int(r))
                colors = all.map { UInt8(clamping: $0.intValue) }
                below = max(0, number(body["below"]) ?? 0)
                fade = min(1, max(0, number(body["fade"]) ?? 0))
                // (Two spaces' pictures and textures as one slides in. A side of 0: no tile, a picture of the whole strip. No
                // url: one that was in the look before, its layer there.)
                textures = (body["textures"] as? [JSONObject] ?? []).prefix(4).compactMap { t in
                    guard let key = t["key"] as? String, let side = number(t["side"]), side == 0 || (4...400).contains(side), let o = number(t["opacity"]) else { return nil }
                    return (key, t["url"] as? String ?? "", side, Float(min(1, max(0, o))))
                }
            }
        }
        private(set) var looks = 0
        // Its colour, the mean of them all, for the cover over Margin's next opening (OwnDesktop).
        private var kept: [Int] = []
        private func keep(_ look: Look) {
            let n = look.colors.count / 3, mean = (0..<3).map { c in stride(from: c, to: n * 3, by: 3).reduce(0) { $0 + Int(look.colors[$1]) } / max(n, 1) }
            guard mean != kept else { return }
            kept = mean
            UserDefaults.standard.set(mean.map { Double($0) / 255 }, forKey: OwnDesktop.ground)
        }
        func show(_ look: Look?) {
            looks += 1
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            defer { CATransaction.commit() }
            if let fade = look?.fade, fade > 0, !ground.isHidden {
                let turn = CATransition()
                (turn.type, turn.duration, turn.timingFunction) = (.fade, fade, CAMediaTimingFunction(name: .default)) // (the page's own, `ease`)
                ground.add(turn, forKey: "look")
            } else { ground.removeAnimation(forKey: "look") }
            guard let look, let picture = Self.picture(look) else { ground.isHidden = true; return }
            keep(look)
            ground.isHidden = false
            let under = max(0, below - look.below), frame = CGRect(x: 0, y: under, width: place.width, height: place.height - under)
            if ground.frame != frame { ground.frame = frame }
            let mask = under > 0 ? nil : edge
            if ground.mask !== mask { ground.mask = mask }
            ground.contents = picture
            // (Each texture drawn once over the strip's whole width: its strength is the layer's.)
            for old in textures where !look.textures.contains(where: { $0.key == old.key }) { old.layer.removeFromSuperlayer() }
            textures.removeAll { $0.layer.superlayer == nil }
            for (i, t) in look.textures.enumerated() {
                let layer: CALayer
                if let kept = textures.first(where: { $0.key == t.key })?.layer { layer = kept } else {
                    guard let drawn = tiled(t.url, side: t.side) else { continue }
                    layer = CALayer()
                    layer.actions = AppColorSheet.still
                    layer.contents = drawn
                    layer.contentsScale = backingScaleFactor
                    ground.addSublayer(layer)
                    textures.append((t.key, layer))
                }
                layer.frame = CGRect(x: 0, y: -under, width: place.width, height: place.height)
                layer.opacity = t.opacity
                layer.zPosition = CGFloat(i) // (a space's picture under the other's grain, whichever came first)
            }
        }
        private static func picture(_ look: Look) -> CGImage? {
            var bytes = [UInt8](repeating: 255, count: look.cols * look.rows * 4)
            for i in 0..<(look.cols * look.rows) { for c in 0..<3 { bytes[i * 4 + c] = look.colors[i * 3 + c] } }
            guard let data = CGDataProvider(data: Data(bytes) as CFData), let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
            return CGImage(width: look.cols, height: look.rows, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: look.cols * 4, space: space,
                           bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: data, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
        }
        // A tile over the whole strip, one's corner at the window's top left, as on the page.
        private func tiled(_ url: String, side: CGFloat) -> CGImage? {
            guard url.hasPrefix("data:image/"), let comma = url.firstIndex(of: ","), let data = Data(base64Encoded: String(url[url.index(after: comma)...])),
                  let source = CGImageSourceCreateWithData(data as CFData, nil), let tile = CGImageSourceCreateImageAtIndex(source, 0, nil) else { return nil }
            if side == 0 { return tile }
            let scale = backingScaleFactor, size = CGSize(width: (place.width * scale).rounded(), height: (place.height * scale).rounded())
            guard let space = CGColorSpace(name: CGColorSpace.sRGB),
                  let ctx = CGContext(data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
            ctx.interpolationQuality = CGFloat(tile.width) == side * scale ? .none : .high
            ctx.draw(tile, in: CGRect(x: 0, y: (below * scale).rounded(), width: side * scale, height: side * scale), byTiling: true)
            return ctx.makeImage()
        }
        // Another of these right behind the menu bar, in one colour: what's seen there while this one is out of the bar's way,
        // as in an app's own full screen. Always there, seen through until then (put in only as the bar came, it could be a
        // frame late). With a level that isn't the ordinary one, neither counts as a window reaching into the bar (`top`).
        fileprivate var under: Band?
        var both: [NSWindow] { [self] + (under.map { [$0] } ?? []) }
        override func close() { under?.close(); super.close() }
        // `white`: the bar's text, black under it then, else near white; nil: not known, all stays as macOS has it. Asked for
        // only as the bar comes: `cover` is called every few ms while the windows' order is looked at.
        func back(_ on: Bool, white: () -> Bool?) {
            guard let under, on == (under.alphaValue == 0) else { return }
            guard on, let white = white() else { under.alphaValue = 0; return }
            under.stay()
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            under.black.backgroundColor = white ? .black : CGColor(gray: 0.95, alpha: 1)
            CATransaction.commit()
            under.alphaValue = 1
        }
        // Over the menu bar, or out of its way: under every ordinary window, never between the apps shown and Margin's base,
        // and seen through (macOS shows what's behind the bar).
        private var covers: Bool?, turns = 0
        func cover(_ on: Bool, slowly: Bool) {
            guard on != covers || !isVisible else { return }
            let was = covers
            covers = on
            turns += 1
            let mine = turns
            ignoresMouseEvents = !on
            if let under, !under.isVisible { under.orderFront(nil) }
            if on {
                if slowly, was == false { alphaValue = 0 }
                level = NSWindow.Level(rawValue: NSWindow.Level.mainMenu.rawValue + 1)
                orderFront(nil)
            }
            let end = { [weak self] in
                guard let self, mine == turns else { return }
                if on { under?.alphaValue = 0; return } // (behind this one again)
                level = NSWindow.Level(rawValue: NSWindow.Level.normal.rawValue - 1)
                orderFront(nil)
            }
            guard slowly, was != nil else { alphaValue = on ? 1 : 0; return end() }
            NSAnimationContext.runAnimationGroup({ $0.duration = 0.12; animator().alphaValue = on ? 1 : 0 }, completionHandler: { MainActor.assumeIsolated { end() } })
        }
    }
    // What's above Margin's window on a display: beside its camera. Nothing on one without: Margin goes up to the top, its menu bar
    // out of sight by itself. (Where macOS doesn't do that for Margin, `BarAway.works`, that bar too, out of sight under the same
    // band. Its own hiding of it works only while Margin is the front app, never over an app it shows.)
    static func top(of screen: NSScreen) -> CGFloat { camera(of: screen) > 0 || !BarAway.works ? line(of: screen) : 0 }
    // How high the menu bar is that's to be out of sight by itself there. 0: there's a band over it, or none to be seen.
    static func hides(on screen: NSScreen) -> CGFloat { camera(of: screen) > 0 || !BarAway.works ? 0 : line(of: screen) }
    private static func camera(of screen: NSScreen) -> CGFloat { noCamera ? 0 : screen.safeAreaInsets.top.rounded(.up) }
    // Where macOS keeps the tops of other apps' windows: the menu bar's line, in sight or not. Nothing where the person has the
    // bar hide by itself, or on a display without one.
    static func line(of screen: NSScreen) -> CGFloat {
        // (On the whole point under the menu bar, which is 34 high where the camera takes 33.5. Begun at 33, Margin's window
        // reached a point into the bar, and as soon as an ordinary window does, macOS 27.3 lays its own copy of the
        // wallpaper behind the bar, over whatever is there.)
        let camera = camera(of: screen), key = screen.frame.debugDescription
        if camera > 0 {
            // (The bar's own height where that's more, as it can be at another resolution. The most it was read as: it's read
            // as less while another app's full screen is on that display.)
            bars[key] = max((screen.frame.maxY - screen.visibleFrame.maxY).rounded(.up), bars[key] ?? 0)
            return max(camera, bars[key] ?? 0)
        }
        let bar = max(0, (screen.frame.maxY - screen.visibleFrame.maxY).rounded(.down))
        // (Read as none while another app's full screen is on that display.)
        if bar > 0 { bars[key] = bar; return bar }
        let hides = (CFPreferencesCopyAppValue("_HIHideMenuBar" as CFString, kCFPreferencesAnyApplication) as? NSNumber)?.boolValue == true
        return hides ? 0 : bars[key] ?? 0
    }
    private static var bars: [String: CGFloat] = [:]
    private static let noCamera = UserDefaults.standard.bool(forKey: "MarginNoCamera") // (to try it on a display that has one)
    // The band above a window's area; `on`: one that's there already, still right.
    static func band(over screen: NSScreen, on: Band?) -> Band? {
        let top = Self.top(of: screen)
        guard top > 0 else { return nil }
        let strip = NSRect(x: screen.frame.minX, y: screen.frame.maxY - top, width: screen.frame.width, height: top)
        if let on, on.camera == top, on.place.maxY == strip.maxY, on.place.minX == strip.minX, on.place.width == strip.width { return on }
        let p = Band(strip), under = Band(strip)
        for w in [p, under] {
            w.isReleasedWhenClosed = false
            w.hidesOnDeactivate = false
            w.animationBehavior = .none
            w.hasShadow = false
            w.ignoresMouseEvents = true
            w.isExcludedFromWindowsMenu = true
            w.collectionBehavior = [.fullScreenAuxiliary, .ignoresCycle, .canJoinAllApplications]
        }
        under.level = NSWindow.Level(rawValue: NSWindow.Level.mainMenu.rawValue - 1)
        under.alphaValue = 0
        p.under = under
        return p
    }
}

// The menu bar out of sight on Margin's Desktop, where no camera and so no band is above its window (BarCalls.swift): faded in as
// the pointer comes to the top edge, and out again. Every other Desktop's is as it was.
final class BarAway {
    // Whether macOS does it for Margin at all. Refused once: the band lies over it from then on, as beside a camera.
    static private(set) var works = BarCalls.shared != nil
    static let fade = 0.12, steps = 8
    private let show: (Float, UInt64) -> Bool, wait: (Double, @escaping @MainActor () -> Void) -> Void
    private(set) var much: [UInt64: Float] = [:] // how much of it is shown, by the Desktop's number; none: as macOS has it
    private var turns: [UInt64: Int] = [:]
    var refused: () -> Void = {}

    init(show: ((Float, UInt64) -> Bool)? = nil, wait: @escaping (Double, @escaping @MainActor () -> Void) -> Void = { s, then in
        DispatchQueue.main.asyncAfter(deadline: .now() + s) { MainActor.assumeIsolated { then() } }
    }) {
        self.show = show ?? { BarCalls.shared?.show($0, on: $1) == true }
        self.wait = wait
    }

    // Out of sight on these, as macOS has it on any other.
    func only(_ spaces: Set<UInt64>, slowly: Bool = false) {
        for s in much.keys where !spaces.contains(s) { hide(false, on: s, slowly: slowly) }
        for s in spaces { hide(true, on: s, slowly: slowly) }
    }
    // (Said again each time it's looked at: a display that came or went, and it was there again with nobody told.)
    func hide(_ hidden: Bool, on space: UInt64, slowly: Bool = false) {
        guard space != 0, hidden || much[space] != nil else { return }
        let to: Float = hidden ? 0 : 1, from = much[space] ?? 1
        if from == to, hidden { _ = puts(0, space); return }
        // (On its way there already.)
        if let turn = turns[space], turn == (hidden ? 1 : -1) { return }
        guard slowly else {
            turns[space] = nil
            if hidden { _ = puts(0, space) } else { back(space) }
            return
        }
        turns[space] = hidden ? 1 : -1
        steps(space, from, to, 1)
    }
    private func steps(_ space: UInt64, _ from: Float, _ to: Float, _ n: Int) {
        guard turns[space] == (to == 0 ? 1 : -1) else { return }
        guard n < Self.steps else {
            turns[space] = nil
            return to == 0 ? _ = puts(0, space) : back(space)
        }
        guard puts(from + (to - from) * Float(n) / Float(Self.steps), space) else { turns[space] = nil; return }
        wait(Self.fade / Double(Self.steps)) { [weak self] in self?.steps(space, from, to, n + 1) }
    }
    private func puts(_ part: Float, _ space: UInt64) -> Bool {
        guard show(part, space) else {
            if Self.works { Diagnostics.warn("desktop: macOS doesn't take the menu bar out of sight: a band over it instead") }
            (Self.works, much[space]) = (false, nil)
            refused()
            return false
        }
        much[space] = part
        return true
    }
    // As macOS has it.
    func back(_ space: UInt64) {
        turns[space] = nil
        if much.removeValue(forKey: space) != nil { _ = show(-1, space) }
    }
    func allBack() { for space in Array(much.keys) { back(space) } }

    // As Mission Control closes, or the front app's windows alone (App Exposé), macOS fades the bar in there again and forgets what
    // it was told (27.0.1, 2027-01-01: it stayed over Margin). So it's said all the while, until that's over.
    static let every = 0.016
    private var left = 0
    func saysAgain(for seconds: Double = 1.2) {
        let says = left > 0
        left = Int((seconds / Self.every).rounded())
        if !says { again() }
    }
    private func again() {
        guard left > 0 else { return }
        left -= 1
        for (space, part) in much where part == 0 && turns[space] == nil { guard puts(0, space) else { return left = 0 } }
        wait(Self.every) { [weak self] in self?.again() }
    }
}

// The Dock's own list of icons, by Accessibility.
nonisolated enum DockList {
    private static let queue = DispatchQueue(label: "margin.dock-list", qos: .userInitiated)
    // `ifUp`: only while it's on the screen and the pointer isn't in it.
    @MainActor static func forgetsPointer(ifUp: Bool) {
        guard !PrivateCalls.inTests, SafariAX.trusted else { return }
        let at = PointerWatch.location
        queue.async {
            guard let pid = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.dock").first?.processIdentifier else { return }
            let app = axApp(pid)
            AXUIElementSetMessagingTimeout(app, 0.5)
            func read(_ e: AXUIElement, _ name: String) -> CFTypeRef? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil }
            guard let list = (read(app, kAXChildrenAttribute) as? [AXUIElement])?.first(where: { read($0, kAXRoleAttribute) as? String == kAXListRole }) else { return }
            if ifUp {
                var origin = CGPoint.zero, size = CGSize.zero
                guard let p = read(list, kAXPositionAttribute), let s = read(list, kAXSizeAttribute), CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID(),
                      AXValueGetValue(p as! AXValue, .cgPoint, &origin), AXValueGetValue(s as! AXValue, .cgSize, &size) else { return }
                let place = CGRect(origin: origin, size: size)
                var on = [CGDirectDisplayID](repeating: 0, count: 8), count: UInt32 = 0
                CGGetDisplaysWithRect(place, 8, &on, &count)
                let shown = (0..<Int(count)).map { CGDisplayBounds(on[$0]).intersection(place) }.map { $0.width * $0.height }.max() ?? 0
                guard shown > place.width * place.height * 0.6, !place.insetBy(dx: -20, dy: -20).contains(at) else { return }
                DispatchQueue.main.async { Diagnostics.note("desktop: the Dock still up with nobody at it: it forgets the pointer") }
            }
            for on in [kCFBooleanTrue, kCFBooleanFalse] { AXUIElementSetAttributeValue(list, kAXFocusedAttribute as CFString, on!) }
        }
    }
}

// Margin gone with the Dock still held: quit from another app's full screen (the Dock takes no ask there), ended by force,
// crashed. A second run of Margin's own program, nothing but this in it, waits for Margin's end, then asks until the Dock is
// back or a new Margin holds it.
nonisolated enum DockKeeper {
    static let argument = "--gives-the-dock-back"
    private static let holder = "MarginDockHolder"
    nonisolated(unsafe) private static var started = false
    @MainActor static func start() {
        guard !started, !PrivateCalls.inTests, let program = Bundle.main.executableURL else { return }
        started = true
        UserDefaults.standard.set(Int(getpid()), forKey: holder)
        let p = Process()
        (p.executableURL, p.arguments) = (program, [argument, "\(getpid())"])
        (p.standardInput, p.standardOutput, p.standardError) = (FileHandle.nullDevice, FileHandle.nullDevice, FileHandle.nullDevice)
        do { try p.run() } catch { Diagnostics.warn("desktop: nothing to give the Dock back after a crash (\(error.localizedDescription))") }
    }
    // The program's start: this run is that second one (its own Margin's pid given), or not.
    static func runs() {
        let a = CommandLine.arguments
        guard let i = a.firstIndex(of: argument), a.count > i + 1, let pid = pid_t(a[i + 1]) else { return }
        signal(SIGTERM, SIG_IGN) // (it ends by itself, right after its Margin)
        let queue = kqueue()
        var ask = kevent(ident: UInt(pid), filter: Int16(EVFILT_PROC), flags: UInt16(EV_ADD | EV_ONESHOT), fflags: NOTE_EXIT, data: 0, udata: nil), end = kevent()
        if kevent(queue, &ask, 1, nil, 0, nil) == 0 { while kevent(queue, nil, 0, &end, 1, nil) < 0, errno == EINTR {} }
        let (real, change) = DesktopLook.calls(), own = UserDefaults.standard
        let get: (() -> Bool)? = real.map { f in { f().boolValue } } ?? (PublicOnly.on ? { PublicDock.hidden } : nil)
        let set: ((Bool) -> Void)? = change.map { f in { f(DarwinBoolean($0)) } } ?? (PublicOnly.on ? { PublicDock.hide($0) } : nil)
        while own.synchronize(), own.bool(forKey: DesktopLook.held), own.integer(forKey: holder) == Int(pid), let get, let set {
            guard get() else { own.removeObject(forKey: DesktopLook.held); own.synchronize(); break }
            set(false)
            usleep(500_000)
        }
        exit(0)
    }
}
