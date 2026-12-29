// Margin's own bar over a quick window (docs/LINK-ROUTING.md "Margin's bar over the quick window"; Tirth, 2026-12-05):
// only the mechanism. What the bar shows and what its buttons do are margin-core's (session/quick.rs `quick_bar`, its
// `quickBar` pushes, which Margin's windows pass here: MarginWindowController.push); its look is its page's and the
// theme's (app/shared/host/quick-bar.ts, app/shared/ui/quick-bar.ts).
//
// - **The panel**: borderless, non-activating (a press on it never activates Margin nor takes the keys from the page),
//   key only while its menu is typed in (`keys`: Arc's "Search Spaces…"; Margin isn't made the active app for it, and the
//   keys go back to the window as it closes), at the normal window level (other apps' windows cover it with its window: an ordinary window), out of
//   Mission Control and the window cycle (`transient`: Mission Control shows the Safari window alone), laid over the
//   quick window's toolbar (its title bar and toolbar, its window buttons included: as tall as Safari draws them, read
//   by Accessibility, `chrome`), ordered just above that window.
// - **The follower** (lab measured on the real Mac, 2026-12-05): every millisecond while its window moves or may be about
//   to (`QuickBarPace`: seldom while it's still, and hidden), the window's
//   composed transform (`SLSGetCatenatedWindowTransform`, a read of another app's window: no permission) is the cheap
//   gate; only while it changes is the window's box read (the window list, ~0.1 ms) and the bar's own transform set to
//   lie over its top (`SLSSetWindowTransform` on Margin's own window), at its scale: through a drag (the window moved by
//   Accessibility), Stage Manager's spring into the strip and out, the strip's thumbnail. Without those two calls the
//   bar hides while the window's box isn't its own size and comes back once it is (Safari's toolbar shows meanwhile).
// - **Hidden** with its window: minimized, its app hidden or quit, on another Space, full screen (left as Safari's,
//   its toolbar its own there), closed; shown again as it comes back. It takes no press while the window springs or
//   sits in the strip (the strip's thumbnail is Stage Manager's to press).
// - **Its page's word**: a press on one of its buttons is the page's (`perform`, for the core); a press anywhere else
//   on the bar drags the window (Accessibility moves it, the follower moves the bar); the pointer's place for its hover
//   (its panel is never key: WebKit's :hover sticks there); its menu's room (`size`).

import AppKit
import ApplicationServices
import WebKit

// ---- the pure parts (shell/tests/quick-bar-tests.swift) ----

nonisolated enum QuickBarMath {
    // Safari's title bar and toolbar in a normal window (measured: QuickBarAX), until its own is read.
    static let defaultChrome: CGFloat = 52
    // A window's corner radius under its toolbar (macOS 27's windows with a toolbar), where its own can't be read. (Safari as
    // Margin starts it has square ones: HostEngine `squareArguments`.)
    static let defaultRadius: CGFloat = 16

    // The bar over a window (top left, points): its top `chrome` points, the panel `room` tall (its menu's).
    static func barFrame(window: CGRect, chrome: CGFloat, room: CGFloat? = nil) -> CGRect {
        CGRect(x: window.minX, y: window.minY, width: window.width, height: max(chrome, room ?? chrome))
    }

    // Whether a composed transform is more than a place: Stage Manager's spring or its strip (a scale or a skew).
    static func springing(_ t: CGAffineTransform) -> Bool {
        abs(t.a - 1) > 0.0005 || abs(t.d - 1) > 0.0005 || abs(t.b) > 0.0005 || abs(t.c) > 0.0005
    }

    // The bar's transform (screen to window, as the window server's) that draws it over the top of its window drawn at
    // `drawn` (the window list's box: Stage Manager's spring and strip scale it), the window being `real` in size.
    static func transform(drawn: CGRect, real: CGSize) -> CGAffineTransform? {
        guard real.width > 0, real.height > 0, drawn.width > 0, drawn.height > 0,
              [drawn.minX, drawn.minY, drawn.width, drawn.height].allSatisfy(\.isFinite) else { return nil }
        let sx = drawn.width / real.width, sy = drawn.height / real.height
        return CGAffineTransform(a: 1 / sx, b: 0, c: 0, d: 1 / sy, tx: -drawn.minX / sx, ty: -drawn.minY / sy)
    }

    // A window at rest at `origin` (top left): its place alone.
    static func placement(_ origin: CGPoint) -> CGAffineTransform {
        CGAffineTransform(a: 1, b: 0, c: 0, d: 1, tx: -origin.x, ty: -origin.y)
    }

    static func same(_ a: CGSize, _ b: CGSize) -> Bool { abs(a.width - b.width) < 0.5 && abs(a.height - b.height) < 0.5 }

    // A window that fills a display (its own full screen): left as Safari's.
    static func fullScreen(_ drawn: CGRect, displays: [CGRect]) -> Bool {
        displays.contains { abs($0.minX - drawn.minX) < 1 && abs($0.minY - drawn.minY) < 1 && abs($0.width - drawn.width) < 1 && abs($0.height - drawn.height) < 1 }
    }

    static let goneWhy = "its window is gone"

    // One look at the window: what the bar does.
    enum Step: Equatable {
        case keep
        case transform(CGAffineTransform, springing: Bool) // placed by its transform (at rest, moved, or mid-spring)
        case rebase(CGRect) // the window's own size changed (a resize): the bar laid out again at its new frame
        case hide(String) // why
    }

    // `canFollow`: the two private calls are there; `composed`: the window's composed transform (nil: unread);
    // `drawn`, `onScreen`: the window list's box and flag (nil: the window's gone); `base`: the window's frame the bar was
    // laid out at; `stable`: the same box was read the look before (the fallback's "it's settled").
    static func step(canFollow: Bool, composed: CGAffineTransform?, drawn: CGRect?, onScreen: Bool, base: CGRect, displays: [CGRect], stable: Bool) -> Step {
        guard let drawn else { return .hide(goneWhy) }
        guard onScreen else { return .hide("its window isn't on screen (minimized, hidden, another Space)") }
        if fullScreen(drawn, displays: displays) { return .hide("its window is in full screen") }
        if canFollow, let composed, springing(composed) {
            guard let t = transform(drawn: drawn, real: base.size) else { return .keep }
            return .transform(t, springing: true)
        }
        if same(drawn.size, base.size) {
            // (Moved, and no call to place the bar there by: laid out there.)
            if !canFollow, abs(drawn.minX - base.minX) >= 0.5 || abs(drawn.minY - base.minY) >= 0.5 { return .rebase(drawn) }
            return .transform(placement(drawn.origin), springing: false)
        }
        // (Another size: a resize, or, without the composed transform to tell, maybe a spring.)
        if canFollow || stable { return .rebase(drawn) }
        return .hide("its window's box isn't its size (a spring, without the calls to follow it)")
    }

    // The window's frame once that look is done: where it was moved to. A drag starts from there, and the bar is laid out
    // there again (its menu opened, its Desktop shown again).
    static func placed(_ base: CGRect, _ step: Step, drawn: CGRect?) -> CGRect {
        guard case .transform(_, springing: false) = step, let drawn else { return base }
        return CGRect(origin: drawn.origin, size: base.size)
    }
}

// How often the follower looks. Every millisecond as its window moves, or may be about to (`stir`), and for half a second
// after. Still, 30 times a second: a move nobody told of (macOS's tiling, another app's) is a frame or two late at most.
// Hidden, four times a second. (Every millisecond all along until 2026-12-28: 1000 wakes a second for each quick window
// left open, seen or not.)
nonisolated struct QuickBarPace {
    enum Speed: Equatable {
        case fast, still, hidden
        // (`canFollow` false: only the window's box to go by, ~0.1 ms a read: never faster than the still pace.)
        func every(canFollow: Bool) -> (interval: DispatchTimeInterval, leeway: DispatchTimeInterval) {
            switch self {
            case .fast where canFollow: (.milliseconds(1), .microseconds(200))
            case .fast, .still: (.milliseconds(33), .milliseconds(4))
            case .hidden: (.milliseconds(250), .milliseconds(100))
            }
        }
    }
    static let after = 0.5
    private var until = -Double.infinity

    mutating func stir(at now: Double) { until = now + Self.after }
    func speed(at now: Double, visible: Bool) -> Speed { now < until ? .fast : visible ? .still : .hidden }
}

// ---- Safari's window through Accessibility ----

nonisolated enum QuickBarAX {
    // The window of `pid` at `frame` (within 2 points; top left).
    static func window(pid: pid_t, frame: CGRect) -> AXUIElement? {
        let app = axApp(pid)
        AXUIElementSetMessagingTimeout(app, 0.5)
        guard let windows = attr(app, kAXWindowsAttribute) as? [AXUIElement] else { return nil }
        return windows.first { w in
            guard let r = rect(w) else { return false }
            return abs(r.minX - frame.minX) <= 2 && abs(r.minY - frame.minY) <= 2 && abs(r.width - frame.width) <= 2 && abs(r.height - frame.height) <= 2
        }
    }

    static func attr(_ e: AXUIElement, _ name: String) -> AnyObject? {
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
    }

    static func rect(_ e: AXUIElement) -> CGRect? {
        guard let p = attr(e, kAXPositionAttribute), let s = attr(e, kAXSizeAttribute),
              CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
        var pt = CGPoint.zero, sz = CGSize.zero
        guard AXValueGetValue(p as! AXValue, .cgPoint, &pt), AXValueGetValue(s as! AXValue, .cgSize, &sz) else { return nil }
        return CGRect(origin: pt, size: sz)
    }

    // How far its page starts below its top: Safari's title bar and toolbar (its tab bar too when it shows), from its
    // web area. Nil: not read.
    static func chrome(of w: AXUIElement) -> CGFloat? {
        guard let top = rect(w)?.minY else { return nil }
        var found: CGFloat?
        func walk(_ e: AXUIElement, _ depth: Int) {
            guard found == nil, depth < 8 else { return }
            if (attr(e, kAXRoleAttribute) as? String) == "AXWebArea", let r = rect(e) { found = r.minY - top; return }
            for k in (attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] { walk(k, depth + 1) }
        }
        walk(w, 0)
        return found.flatMap { (20...200).contains($0) ? $0 : nil }
    }

    static func move(_ w: AXUIElement, to p: CGPoint) -> Bool {
        var at = p
        guard let v = AXValueCreate(.cgPoint, &at) else { return false }
        return AXUIElementSetAttributeValue(w, kAXPositionAttribute as CFString, v) == .success
    }

    static func raise(_ w: AXUIElement) -> Bool {
        AXUIElementSetMessagingTimeout(w, pressWithin)
        defer { AXUIElementSetMessagingTimeout(w, moveWithin) }
        let main = AXUIElementSetAttributeValue(w, kAXMainAttribute as CFString, kCFBooleanTrue) == .success
        return AXUIElementPerformAction(w, kAXRaiseAction as CFString) == .success || main
    }

    // Its window's moves give up soon, the next one is on its way; one of its buttons is waited for.
    static let moveWithin: Float = 0.1, pressWithin: Float = 1
    // One of its window's own buttons pressed (close, minimize, zoom: its full screen). (`QuickBarHand`'s, never the main thread.)
    static func press(_ w: AXUIElement, _ button: String) -> Bool {
        AXUIElementSetMessagingTimeout(w, pressWithin)
        defer { AXUIElementSetMessagingTimeout(w, moveWithin) }
        guard let b = attr(w, button) else { return false }
        AXUIElementSetMessagingTimeout(b as! AXUIElement, pressWithin)
        return AXUIElementPerformAction(b as! AXUIElement, kAXPressAction as CFString) == .success
    }
}

// What's asked of the window's browser as the bar is dragged or a button pressed, one after another off the main thread: a
// browser that doesn't answer for a moment held all of Margin up, 0.1 s for each move. Only the newest point is kept while
// one is on its way; a press comes after the move before it.
nonisolated final class QuickBarHand: @unchecked Sendable {
    private let queue = DispatchQueue(label: "margin.quick-bar.hand", qos: .userInteractive)
    private let lock = NSLock()
    private var next: (() -> Void)?, moving = false

    func move(_ to: @escaping () -> Void) {
        lock.lock()
        defer { lock.unlock() }
        next = to
        guard !moving else { return }
        moving = true
        queue.async { [self] in while let step = take() { step() } }
    }
    private func take() -> (() -> Void)? {
        lock.lock()
        defer { lock.unlock() }
        defer { next = nil }
        if next == nil { moving = false }
        return next
    }
    func press(_ button: @escaping () -> Void) { queue.async { button() } }
}

// ---- the panel ----

final class QuickBarPanel: NSPanel {
    // (`moveToActiveSpace` comes and goes, `comesIn`. `canJoinAllApplications`: never one of
    // Margin's own in Stage Manager, which otherwise swept it into the strip as a thumbnail of its own, apart from its
    // window's (a regular app's panel, transient or not: the lab and the real Mac, 2026-12-05); the follower places it.)
    static let behavior: NSWindow.CollectionBehavior = [.transient, .ignoresCycle, .fullScreenDisallowsTiling, .canJoinAllApplications]

    init() {
        super.init(contentRect: NSRect(x: -30000, y: -30000, width: 600, height: QuickBarMath.defaultChrome), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        level = .normal
        collectionBehavior = Self.behavior
        animationBehavior = .none
        hidesOnDeactivate = false
        canHide = false // (Margin hidden, its window stays where the person reads it: HostEngine `goAway`)
        isReleasedWhenClosed = false
        isExcludedFromWindowsMenu = true
        becomesKeyOnlyIfNeeded = true
        isMovable = false
    }

    var allowKey = false // (its menu's field: `QuickBarController.keys`)
    var lostKey: (() -> Void)?
    override var canBecomeKey: Bool { allowKey }
    override var canBecomeMain: Bool { false }
    override func resignKey() { super.resignKey(); lostKey?() }
}

// The follower's state, shared between its queue and the main thread.
private final class QuickBarFollow: @unchecked Sendable {
    let lock = NSLock()
    var base = CGRect.zero // the window's frame: its size the one the bar is laid out at, its place the last one seen at rest or moved (top left)
    var visible = false
    var rebasing = false // the main thread laying it out again: the follower holds off
    var springing = false
    var lastComposed: CGAffineTransform?
    var pace = QuickBarPace()
    var settleUntil = -Double.infinity, lookedAt = -Double.infinity
    var lastDrawn: CGRect?, lastOn = false // (its window, on the screen)
    var displays: [CGRect] = [] // (top left; read again as one comes, goes or changes its size)
    var hiddenWhy: String?
    func with<T>(_ fn: (QuickBarFollow) -> T) -> T { lock.lock(); defer { lock.unlock() }; return fn(self) }
}

// The follower's timer: `look` at the pace it says each time, on the bars' one queue.
nonisolated private final class QuickBarTimer: @unchecked Sendable {
    private let queue: DispatchQueue, canFollow: Bool, look: () -> QuickBarPace.Speed
    private var source: DispatchSourceTimer?, speed: QuickBarPace.Speed?, over = false // (the queue's)

    init(queue: DispatchQueue, canFollow: Bool, look: @escaping () -> QuickBarPace.Speed) {
        (self.queue, self.canFollow, self.look) = (queue, canFollow, look)
        again()
    }
    // A look now, the next ones as fast as it says.
    func again() { queue.async { [self] in tick() } }
    func cancel() {
        queue.async { [self] in
            over = true
            source?.cancel()
            source = nil
        }
    }
    private func tick() {
        guard !over else { return }
        let next = look()
        guard next != speed else { return }
        speed = next
        source?.cancel()
        // (Strict, never put off to save power, only as it follows a move.)
        let t = DispatchSource.makeTimerSource(flags: next == .fast && canFollow ? .strict : [], queue: queue)
        let (interval, leeway) = next.every(canFollow: canFollow)
        t.schedule(deadline: .now() + interval, repeating: interval, leeway: leeway)
        t.setEventHandler { [weak self] in self?.tick() }
        source = t
        t.resume()
    }
}

// One quick window's bar.
@MainActor
final class QuickBarController: NSObject, OverlayPageOwner {
    let quickId: String
    let window: Int // its Safari window (the window server's number)
    let pid: pid_t
    private let pages: OverlayPages
    private let sky: SkyLight?
    private let harness: Bool
    private weak var owner: QuickBars?
    private(set) var panel: QuickBarPanel?
    private(set) var webView: OverlayWebView?
    private var ready = false
    private var waiting: [String] = []
    private var ax: AXUIElement?
    private let hand = QuickBarHand()
    private var chrome = QuickBarMath.defaultChrome
    private var room: CGFloat?
    private var buttons: [(rect: CGRect, kind: ButtonKind)] = []
    private enum ButtonKind: Int { case button, field, own } // (`field`: most of the bar, it drags the window too; `own`: its window's three)
    private var drag: (start: CGPoint, origin: CGPoint, moving: Bool)?
    private let follow = QuickBarFollow()
    private var timer: QuickBarTimer?
    private static let queue = DispatchQueue(label: "margin.quick-bar.follow", qos: .userInteractive)
    // (The tests and the log read these.)
    private(set) var told: [String] = []
    private(set) var hiddenWhy: String?
    private(set) var transformsSet = 0

    init(quickId: String, window: Int, pid: pid_t, frame: CGRect, pages: OverlayPages, sky: SkyLight?, owner: QuickBars, harness: Bool) {
        self.quickId = quickId
        self.window = window
        self.pid = pid
        self.pages = pages
        self.sky = sky
        self.owner = owner
        self.harness = harness
        super.init()
        follow.base = frame
        follow.displays = Self.displaysNow()
        make()
        screenObserver = NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.displaysChanged() }
        }
        if !harness { readAX(frame: frame) }
    }

    var canFollow: Bool { sky?.canFollow == true }

    // ---- the displays ----

    static var displaysNow: () -> [CGRect] = { NSScreen.screens.map { ScreenGeometry.appKitRect($0.frame) } } // (top left: the same flip both ways; the tests' are their own)
    private var screenObserver: NSObjectProtocol?
    var displays: [CGRect] { follow.with { $0.displays } }
    // (A bar went on by the ones there as its window opened: hidden, or left standing, on a display plugged in since.)
    private func displaysChanged() {
        let now = Self.displaysNow()
        guard now != displays else { return }
        follow.with { $0.displays = now }
        (joins, came, misses) = (now.count == 1, false, 0)
        guard timer != nil else { return }
        stir()
    }

    // ---- its page ----

    private func make() {
        let panel = QuickBarPanel()
        let webView = pages.makeWebView(size: panel.frame.size)
        webView.autoresizingMask = [.width, .height]
        webView.needsKeyForPress = { false } // (a press on it never takes the keys from the page)
        webView.onPointer = { [weak self] p in
            guard let p else { self?.tell(#"{"type":"quickBarHover"}"#); return }
            self?.tell(#"{"type":"quickBarHover","x":\#(Double(p.x)),"y":\#(Double(p.y))}"#)
        }
        webView.onPress = { [weak self] phase, at, local in self?.pressed(phase, at: at, local: local) }
        webView.takesEditKeys = { [weak panel] in panel?.allowKey == true }
        panel.lostKey = { [weak self] in self?.lostKeys() }
        pages.bridge.register(webView, self)
        panel.contentView = webView
        self.panel = panel
        self.webView = webView
        pages.ready { [weak webView] in webView?.load(URLRequest(url: OverlaySchemeHandler.quickBarPage)) }
    }

    private(set) var last: String? // the core's word on the bar, the newest (its page loaded again, or its bar made anew, has it first)
    var frame: CGRect { follow.with { $0.base } }
    private let since = ProcessInfo.processInfo.systemUptime
    var isNew: Bool { ProcessInfo.processInfo.systemUptime - since < 2 }
    func push(_ json: String) {
        last = json
        say(json)
    }
    // (What isn't the bar: how its rows light up.)
    func say(_ json: String) {
        guard ready else { waiting.append(json); return }
        tell(json)
    }

    private func tell(_ json: String) {
        guard let webView, ready else { return }
        told.append(String(json.prefix(80)))
        if told.count > 50 { told.removeFirst(told.count - 50) }
        webView.callAsyncJavaScript("marginQuickBar.receive(m)", arguments: ["m": json], in: nil, in: .page) { result in
            if case .failure(let error) = result { Diagnostics.warn("quick bar: a push into its page failed: \(error.localizedDescription)") }
        }
    }

    func pageHello() -> String {
        let theme = owner?.theme() ?? "null", clean = owner?.cleanTheme(theme) ?? "null"
        let profiles = owner?.profiles() ?? "null"
        let instant = owner?.instantHighlights() == true
        return #"{"theme":\#(theme),"clean":\#(clean),"profiles":\#(profiles),"instantHighlights":\#(instant)}"#
    }

    func pageSend(type: String, payload: JSONObject) async throws -> JSONObject { ["ok": false, "error": "not a request of this page"] }

    func pageSaid(_ op: String, _ body: JSONObject) {
        switch op {
        case "ready":
            ready = true
            tellRoom()
            let early = waiting
            waiting = []
            // (Its page loaded again, its process ended: what it showed. Empty it lay over the browser's own buttons, 2026-12-29.)
            if let last, !early.contains(last) { tell(last) }
            for json in early { tell(json) }
            owner?.refresh(self)
        case "perform":
            guard let name = body["name"] as? String, name.hasPrefix("quickBar."), name.count <= 32 else { return }
            performed(name, body["arg"] as? JSONObject ?? [:])
        case "size":
            let h = (body["height"] as? NSNumber).map { CGFloat(truncating: $0) }
            room = h.flatMap { $0.isFinite && $0 > chrome ? min($0, 600) : nil }
            layOut()
        case "keys":
            keys(body["on"] as? Bool == true)
        case "buttons":
            buttons = (body["rects"] as? [[Any]] ?? []).compactMap { r in
                guard r.count == 5, let x = num(r[0]), let y = num(r[1]), let w = num(r[2]), let h = num(r[3]), let kind = num(r[4]) else { return nil }
                return (CGRect(x: x, y: y, width: w, height: h), ButtonKind(rawValue: Int(kind)) ?? .button)
            }
        case "log":
            if let text = body["text"] as? String { Diagnostics.note("quick bar's page: \(text.prefix(300))") }
        default:
            break
        }
    }

    // Its menu's field: the panel key while the menu is open, then the keys back to its window (Margin never the app in front).
    var typing: Bool { panel?.allowKey == true }
    private func keys(_ on: Bool) {
        guard let panel, panel.allowKey != on else { return }
        panel.allowKey = on
        guard !harness else { return }
        if on {
            if let webView { panel.makeFirstResponder(webView) }
            panel.makeKey()
        } else if panel.isKeyWindow {
            panel.resignKey()
            MarginWindowController.activate(pid)
        }
    }
    // A press in another window, or the keys gone to one: its menu closes.
    func pressedElsewhere() { if room != nil || typing { tell(#"{"type":"pressOutside"}"#) } }
    // (The press that opens it also brings its window in front, which gets the keys a moment later: taken back, the menu left
    // open. It closed at once, 2026-12-28.)
    private func lostKeys() {
        guard typing, ProcessInfo.processInfo.systemUptime - frontedAt < 1, NSEvent.pressedMouseButtons == 0,
              NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else { return pressedElsewhere() }
        DispatchQueue.main.async { [weak self] in if let self, typing { panel?.makeKey() } }
    }
    private var frontedAt = -Double.infinity

    private func tellRoom() {
        tell(#"{"type":"quickBarRoom","height":\#(Double(chrome)),"radius":\#(Double(sky?.cornerRadii(of: window)?.first ?? QuickBarMath.defaultRadius))}"#)
    }

    // ---- its buttons ----

    private func performed(_ name: String, _ arg: JSONObject) {
        switch name {
        case "quickBar.minimize":
            if let ax { hand.press { _ = QuickBarAX.press(ax, kAXMinimizeButtonAttribute) } }
        case "quickBar.zoom":
            // (Safari's own green button: its full screen; the bar hides there and comes back as it leaves.)
            if let ax { hand.press { _ = QuickBarAX.press(ax, kAXFullScreenButtonAttribute) || QuickBarAX.press(ax, kAXZoomButtonAttribute) } }
        default:
            owner?.perform?(quickId, name, arg)
        }
    }

    // Its window in front with the keys, if it isn't: its app first, else it's raised only as far as under the window of the
    // app that was in front.
    private func comesFront() {
        guard let ax, let owner, !owner.isFront(self) else { return }
        let (pid, window) = (pid, window), alone = owner.becomesFront(pid, window)
        frontedAt = ProcessInfo.processInfo.systemUptime
        hand.press { [weak self, weak owner] in
            let raised = QuickBarAX.raise(ax)
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    guard alone || raised, !(alone && self?.typing == true) else { return } // (its menu's field has them by now)
                    owner?.takesKeys(pid, window, alone)
                }
            }
        }
    }

    // A press on the bar: one of its buttons is the page's; anywhere else it drags the window (Accessibility), the
    // follower bringing the bar along. On its field, most of the bar, it does once it has moved: no press then.
    // And as on any window's title bar it brings the window in front, but for its own three buttons, or with ⌘ held.
    nonisolated static let slop: CGFloat = 4
    private func pressed(_ phase: String, at: CGPoint, local: CGPoint) {
        stir()
        switch phase {
        case "began":
            let on = buttons.first { $0.rect.insetBy(dx: -2, dy: -2).contains(local) }
            if on == nil { tell(#"{"type":"pressOutside"}"#) }
            // (Else the bar alone comes up over the app in front, its page still behind that: 2026-12-28.)
            NSApp.preventWindowOrdering()
            if on?.kind != .own, !NSEvent.modifierFlags.contains(.command) { comesFront() }
            drag = on == nil || on?.kind == .field ? (at, follow.with { $0.base.origin }, on == nil) : nil
        case "moved":
            if let d = drag, !d.moving {
                guard hypot(at.x - d.start.x, at.y - d.start.y) > Self.slop else { return }
                drag = (at, d.origin, true)
                tell(#"{"type":"quickBarDragged"}"#)
            }
            guard let drag, let ax else { return }
            let to = CGPoint(x: drag.origin.x + at.x - drag.start.x, y: drag.origin.y + at.y - drag.start.y)
            hand.move { _ = QuickBarAX.move(ax, to: to) }
        default:
            drag = nil
        }
    }

    // ---- Safari's window ----

    // (Accessibility lists no window on another Desktop: read once its own is shown, `QuickBars.changed`.)
    private(set) var stale = false
    func readsAgain() {
        stale = true
        if !harness, hiddenWhy == nil { readAX(frame: follow.with { $0.base }) }
    }
    private func readAX(frame: CGRect) {
        let pid = self.pid
        DispatchQueue.global(qos: .userInitiated).async {
            let w = QuickBarAX.window(pid: pid, frame: frame)
            let c = w.flatMap(QuickBarAX.chrome(of:))
            if let w { AXUIElementSetMessagingTimeout(w, QuickBarAX.moveWithin) } // (6 s each else)
            DispatchQueue.main.async {
                MainActor.assumeIsolated {
                    if let w { self.ax = w; self.stale = false } else if self.stale { return }
                    if let c, abs(c - self.chrome) >= 0.5 { self.chrome = c; self.tellRoom(); self.layOut() }
                    Diagnostics.note("quick bar \(self.quickId): Safari's window \(w == nil ? "not found by Accessibility (no drag, no window buttons)" : "found"), its toolbar \(c.map { "\(Int($0)) pt" } ?? "not read (\(Int(self.chrome)) pt)")")
                }
            }
        }
    }

    // ---- shown, hidden, laid out ----

    // The panel at the window's frame (its bar, and its menu's room), its transform its place.
    private func layOut() {
        guard let panel, !harness else { return }
        let base = follow.with { $0.base }
        let frame = QuickBarMath.barFrame(window: base, chrome: chrome, room: room)
        follow.with { $0.rebasing = true }
        panel.setFrame(ScreenGeometry.appKitRect(frame), display: true)
        if canFollow, let sky, sky.setTransform(QuickBarMath.placement(base.origin), ofOwn: panel.windowNumber) { transformsSet += 1 }
        follow.with { $0.rebasing = false }
    }

    func show() {
        guard let panel else { return }
        hiddenWhy = nil
        (misses, came) = (0, false)
        if !harness {
            layOut()
            comesIn(panel)
            staysAbove()
            panel.ignoresMouseEvents = false
        }
        follow.with { $0.visible = true; $0.hiddenWhy = nil }
        startFollowing()
    }
    // On the Desktop its window is on. Ordered in, a window of Margin's is on Margin's Desktop, or with `moveToActiveSpace` on the one
    // shown on the display in use. With one display that's the right one. With two it may be Margin's: then without, and laid out again,
    // it's on the Desktop shown at its place (27.3, 2026-12-25: the bar was on Margin's Desktop, seen on neither).
    // (Where it is by then macOS says a moment later: the one way, and the other the next time it's found elsewhere.)
    private var joins = NSScreen.screens.count == 1, came = false, misses = 0
    private func comesIn(_ panel: NSPanel) {
        if came, apart { joins.toggle() }
        came = true
        if panel.isVisible { panel.orderOut(nil) }
        panel.collectionBehavior = joins ? QuickBarPanel.behavior.union(.moveToActiveSpace) : QuickBarPanel.behavior
        panel.orderFrontRegardless()
        layOut() // (macOS may have it on the display in use, at the same place there)
        orderAbove(again: false)
    }
    private var apart: Bool {
        guard let panel, let mine = owner?.spaces(panel.windowNumber), let its = owner?.spaces(window), !mine.isEmpty, !its.isEmpty else { return false }
        return Set(mine).isDisjoint(with: its)
    }
    // (Its browser raises its window a moment after it's made the active app or clicked, over the bar by then: 2026-12-23.)
    private var stays = 0
    func staysAbove() {
        stays += 1
        let mine = stays
        for wait in [0.03, 0.08, 0.16, 0.3, 0.6, 1.2] {
            DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in if let self, stays == mine, hiddenWhy == nil { orderAbove() } }
        }
    }

    // Its window gone (the follower read it so): the bar dropped by its owner.
    func windowGone() {
        hide(QuickBarMath.goneWhy)
        owner?.gone(self)
    }

    func hide(_ why: String) {
        guard hiddenWhy != why else { return }
        hiddenWhy = why
        follow.with { $0.visible = false; $0.hiddenWhy = why }
        panel?.orderOut(nil)
        Diagnostics.note("quick bar \(quickId): hidden (\(why))")
    }

    // Just above its window in the window list (only when it isn't).
    func orderAbove(again: Bool = true) {
        guard let panel, !harness, panel.isVisible else { return }
        if again, apart { return comesIn(panel) }
        let list = (CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]]) ?? []
        let numbers = list.compactMap { $0[kCGWindowNumber as String] as? Int }
        if let b = numbers.firstIndex(of: panel.windowNumber), let w = numbers.firstIndex(of: window), b + 1 == w { return }
        panel.order(.above, relativeTo: window)
    }

    func focus(_ on: Bool) { tell(#"{"type":"quickBarFocus","on":\#(on)}"#) }

    // ---- the follower ----

    // Its window moves, or may be about to: followed every millisecond from now (`QuickBarPace`).
    func stir() {
        follow.with { $0.pace.stir(at: ProcessInfo.processInfo.systemUptime) }
        timer?.again()
    }

    private func startFollowing() {
        stir()
        guard timer == nil, !harness else { return }
        let sky = self.sky, window = self.window, follow = self.follow
        let panelNumber = panel?.windowNumber ?? 0
        let canFollow = self.canFollow
        var ptrs: [UnsafeRawPointer?] = [UnsafeRawPointer(bitPattern: UInt(window)), UnsafeRawPointer(bitPattern: UInt(max(0, panelNumber)))]
        let one = CFArrayCreate(nil, &ptrs, 2, nil)
        var display: CGRect?
        let read = { [weak self] (now: Double) in
            // (The cheap gate: the composed transform, read at each look; the box only while it changes, and every
            // 250 ms anyway for what moves nothing (hidden, another Space).)
            var composed: CGAffineTransform?
            if canFollow { composed = sky?.composedTransform(of: window) }
            let look = follow.with { f -> Bool in
                if f.rebasing { return false }
                if canFollow, composed != f.lastComposed {
                    (f.lastComposed, f.settleUntil) = (composed, now + 0.03)
                    f.pace.stir(at: now)
                }
                guard !canFollow || now < f.settleUntil || now - f.lookedAt >= 0.25 || f.pace.speed(at: now, visible: f.visible) == .hidden else { return false }
                f.lookedAt = now
                return true
            }
            guard look, let one else { return }
            let both = (CGWindowListCreateDescriptionFromArray(one) as? [[String: Any]]) ?? []
            let d = both.first { ($0[kCGWindowNumber as String] as? Int) == window }
            let barOnScreen = both.first { ($0[kCGWindowNumber as String] as? Int) == panelNumber }?[kCGWindowIsOnscreen as String] as? Bool ?? false
            let drawn: CGRect? = (d?[kCGWindowBounds as String] as? [String: CGFloat]).flatMap { b in
                guard let x = b["X"], let y = b["Y"], let w = b["Width"], let h = b["Height"] else { return nil }
                return CGRect(x: x, y: y, width: w, height: h)
            }
            let onScreen = d?[kCGWindowIsOnscreen as String] as? Bool ?? false
            let (step, wasVisible, springChanged, displays) = follow.with { f -> (QuickBarMath.Step, Bool, Bool?, [CGRect]) in
                let stable = drawn == f.lastDrawn
                if !stable || onScreen != f.lastOn { f.pace.stir(at: now) }
                (f.lastDrawn, f.lastOn) = (drawn, onScreen)
                let step = QuickBarMath.step(canFollow: canFollow, composed: composed, drawn: drawn, onScreen: onScreen, base: f.base, displays: f.displays, stable: stable)
                f.base = QuickBarMath.placed(f.base, step, drawn: drawn)
                var changed: Bool?
                if case .transform(_, let springing) = step, springing != f.springing { f.springing = springing; changed = springing }
                return (step, f.visible, changed, f.displays)
            }
            // (On another display by now, by a drag or as it's put where the person is: its Desktop is another too, and the bar, its own
            // frame on the one before, stayed there, 2026-12-25.)
            if displays.count > 1, onScreen, let drawn, let now = displays.first(where: { $0.contains(CGPoint(x: drawn.midX, y: drawn.midY)) }), now != display {
                if display != nil, wasVisible { DispatchQueue.main.async { MainActor.assumeIsolated { self?.rebase(drawn); self?.staysAbove() } } }
                display = now
            }
            switch step {
            case .keep:
                return
            case .transform(let t, _):
                if wasVisible, let sky, panelNumber > 0 { _ = sky.setTransform(t, ofOwn: panelNumber) }
                // (Shown, its window on screen, but the bar not: it was ordered in on another Space. In again, here.)
                let lost = wasVisible && onScreen && !barOnScreen
                if !wasVisible || springChanged != nil || lost {
                    DispatchQueue.main.async { MainActor.assumeIsolated { self?.followed(visible: true, springing: springChanged, lost: lost) } }
                }
            case .rebase(let r):
                DispatchQueue.main.async { MainActor.assumeIsolated { self?.rebase(r) } }
            case .hide(let why) where why == QuickBarMath.goneWhy:
                // (Gone, shown or not: dropped, its number out of the quick set.)
                DispatchQueue.main.async { MainActor.assumeIsolated { self?.windowGone() } }
            case .hide(let why):
                if wasVisible { DispatchQueue.main.async { MainActor.assumeIsolated { self?.hide(why) } } }
            }
        }
        timer = QuickBarTimer(queue: Self.queue, canFollow: canFollow) {
            let now = ProcessInfo.processInfo.systemUptime
            read(now)
            return follow.with { $0.pace.speed(at: now, visible: $0.visible) }
        }
    }

    // (On its way in with its Desktop, by a swipe: ordered in now the bar would be on the one that's left. Once it's there.)
    private var arriving = false
    private func arrives() {
        guard !arriving else { return }
        arriving = true
        let from = ProcessInfo.processInfo.systemUptime
        func look() {
            guard panel != nil else { return }
            let there = owner?.isShown(window) != false
            guard there || ProcessInfo.processInfo.systemUptime - from > 3 else { return DispatchQueue.main.asyncAfter(deadline: .now() + 0.03) { MainActor.assumeIsolated { look() } } }
            arriving = false
            if there, follow.with({ $0.lastOn }) { followed(visible: true, springing: nil, lost: true) }
        }
        look()
    }
    private var foundAt = 0.0
    private func followed(visible: Bool, springing: Bool?, lost: Bool = false) {
        if hiddenWhy != nil || lost {
            guard !arriving else { return }
            if owner?.isShown(window) == false { return arrives() }
        }
        if hiddenWhy != nil { show() } else if lost, let panel, !harness, ProcessInfo.processInfo.systemUptime - foundAt > (misses < 8 ? 0.1 : 2) {
            misses += 1
            foundAt = ProcessInfo.processInfo.systemUptime // (the follower says so every millisecond until it's there)
            comesIn(panel)
            staysAbove()
            Diagnostics.note("quick bar \(quickId): ordered in again where its window is (it was on another Space)")
        }
        if let springing {
            // (Mid-spring or in the strip: no press of its own; its menu closed.)
            panel?.ignoresMouseEvents = springing
            if springing { tell(#"{"type":"pressOutside"}"#) } else { orderAbove() }
        }
    }

    private func rebase(_ r: CGRect) {
        follow.with { $0.base = r }
        if hiddenWhy != nil { show() } else { layOut() }
    }

    func stop() {
        screenObserver.map(NotificationCenter.default.removeObserver)
        screenObserver = nil
        timer?.cancel()
        timer = nil
        if let webView {
            pages.bridge.unregister(webView)
            pages.forget(webView)
            webView.onPointer = nil
            webView.onPress = nil
        }
        panel?.orderOut(nil)
        panel?.contentView = nil
        panel?.close()
        panel = nil
        webView = nil
    }
}

// Every quick window's bar: the core's pushes for them, and what the shell asks of them.
@MainActor
final class QuickBars {
    private let pages: OverlayPages
    private let harness: Bool
    var sky: () -> SkyLight? = { nil }
    // The theme package its page draws with (JSON; nil: Arcadia), and Margin's profiles' names (JSON).
    var theme: () -> String? = { nil }
    var cleanTheme: (String) -> String? = { _ in nil } // (MarginWindows `cleanTheme`)
    var instantHighlights: () -> Bool = { false }
    func highlightsChanged() {
        guard !bars.isEmpty else { return }
        let message = #"{"type":"quickBarHighlights","instant":\#(instantHighlights())}"#
        for bar in bars.values { bar.say(message) }
    }
    var profiles: () -> String = { "null" }
    // Its buttons for the core: `quickBar.close`, `quickBar.copy`, `quickBar.open` (and its space).
    var perform: ((String, String, JSONObject) -> Void)?
    // The quick windows' window numbers changed (the host never takes them as its own: margin-core kinds.rs).
    var onWindows: ((Set<Int>) -> Void)?
    // One of them closed, or was let go: its window's number and its browser.
    var onGone: ((_ quickId: String, _ window: Int, _ pid: pid_t, _ frame: CGRect) -> Void)?
    private(set) var bars: [String: QuickBarController] = [:]
    var numbers: [String: LinkFront.WindowNumber] = [:] // for the one being brought in front: its window by now (Safari may make its first one anew)
    private var pending: [String: String] = [:] // the core's bar for a quick window whose window isn't found yet
    private var observers: [NSObjectProtocol] = []
    private var monitor: Any?

    init(pages: OverlayPages, harness: Bool = false) {
        self.pages = pages
        self.harness = harness
    }

    var windows: Set<Int> { Set(bars.values.map(\.window)) }
    var typing: Bool { bars.values.contains(where: \.typing) } // (in one's menu)

    // The core's `quickBar { quickId, bar }` (bar null: gone).
    func push(_ json: String) {
        guard let data = json.data(using: .utf8), let m = (try? JSONSerialization.jsonObject(with: data)) as? JSONObject,
              let id = m["quickId"] as? String else { return }
        if m["bar"] is NSNull || m["bar"] == nil {
            pending[id] = nil
            guard let bar = bars.removeValue(forKey: id) else { return }
            bar.stop()
            onWindows?(windows)
            if bars.isEmpty { unwatch() }
            Diagnostics.note("quick bar \(id): gone")
            onGone?(id, bar.window, bar.pid, bar.frame)
            return
        }
        if let bar = bars[id] { bar.push(json) } else { pending[id] = json }
    }

    // A quick window the browser made (its id and its frame as the browser said it, top left): its window found in the
    // window server's list and its bar made over it; its number known before it's brought in front, so the host never
    // takes it (margin-core kinds.rs). Stage Manager moves a new window right of its strip as it comes (the real Mac:
    // asked at x 103, at 221), so it's its app's window of that size, at that place if there's one,
    // else the newest such one no bar has (a window number grows). Not listed yet: looked for again each frame for up
    // to 1.5 s (its listing is the event). Never found: no bar (Safari's toolbar stays on it).
    func made(_ quickId: String, frame: CGRect, bundle: String, tries: Int = 90, then: @escaping @MainActor (Int?) -> Void = { _ in }) {
        guard bars[quickId] == nil else { return then(bars[quickId]?.window) }
        guard let app = Self.running(bundle) else {
            Diagnostics.note("quick bar \(quickId): its browser (\(bundle)) not found running: Safari's toolbar left on it")
            return then(nil)
        }
        let pid = app.processIdentifier
        // (The host's own read of the window server's list: every window of the app, on every Space.)
        let list = CGWindowSource().read(of: [pid]) ?? []
        let taken = windows.union(excluded())
        let candidates: [(number: Int, rect: CGRect)] = list.compactMap { w in
            guard w.pid == pid, w.layer == 0, !taken.contains(w.number),
                  [w.bounds.minX, w.bounds.minY, w.bounds.width, w.bounds.height].allSatisfy(\.isFinite) else { return nil }
            return (w.number, w.bounds)
        }
        let found = Self.pick(candidates, frame: frame)
        guard let (number, rect) = found else {
            guard tries > 0, !harness else {
                let sizes = candidates.map { Self.said($0.rect) }.prefix(6).joined(separator: "; ")
                let held = list.filter { taken.contains($0.number) && abs($0.bounds.width - frame.width) <= 2 && abs($0.bounds.height - frame.height) <= 2 }.map(\.number)
                Diagnostics.note("quick bar \(quickId): its window not found in the window list (\(Self.said(frame)) said; pid \(pid), \(candidates.count) of its windows listed: \(sizes); of its size but held by the host or a bar: \(held)): Safari's toolbar left on it")
                return then(nil)
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0 / 60) { [weak self] in
                guard let self else { return then(nil) }
                self.made(quickId, frame: frame, bundle: bundle, tries: tries - 1, then: then)
            }
            return
        }
        let bar = place(quickId, window: number, pid: pid, frame: rect)
        Diagnostics.note("quick bar \(quickId): over window \(number) at \(Self.said(rect))\(bar.canFollow ? "" : " (its springs not followed: the calls are missing)")")
        then(number)
    }

    // Its bar made over its window, found: its number told as a quick window's (exactly the bars' windows, nothing else).
    @discardableResult
    func place(_ quickId: String, window number: Int, pid: pid_t, frame rect: CGRect) -> QuickBarController {
        let bar = QuickBarController(quickId: quickId, window: number, pid: pid, frame: rect, pages: pages, sky: sky(), owner: self, harness: harness)
        bars[quickId] = bar
        numbers[quickId]?.value = number
        if let json = pending.removeValue(forKey: quickId) { bar.push(json) }
        onWindows?(windows)
        watch()
        bar.show()
        return bar
    }

    // Its window read gone (closed, with no word from the browser: its copy gone, or no Margin window to tell it): the bar
    // dropped, its number out of the quick set at once (a window number held there would be taken for the person's).
    func gone(_ bar: QuickBarController) {
        guard bars[bar.quickId] === bar else { return }
        bars[bar.quickId] = nil
        bar.stop()
        onWindows?(windows)
        if bars.isEmpty { unwatch() }
        Diagnostics.note("quick bar \(bar.quickId): its window \(bar.window) closed: dropped")
        // (Safari's first one after a start in hiding: made, and another in its place 0.1 s later as it comes out, 27.3.)
        let closed = { [self] in onGone?(bar.quickId, bar.window, bar.pid, bar.frame) ?? () }
        guard !harness, bar.isNew, let bundle = NSRunningApplication(processIdentifier: bar.pid)?.bundleIdentifier else { return closed() }
        pending[bar.quickId] = bar.last
        made(bar.quickId, frame: bar.frame, bundle: bundle, tries: 60) { [weak self] in
            guard $0 == nil else { return }
            self?.pending[bar.quickId] = nil
            closed()
        }
    }
    // Safari's toolbar gone from its windows, all at once, or back: how high it is in these now.
    func readsAgain() { for bar in bars.values { bar.readsAgain() } }

    // A running app by its bundle id: LaunchServices' answer, else the workspace's list (the real Mac, 2026-12-05 16:01:
    // the first came back empty for a Safari running all along).
    static func running(_ bundle: String) -> NSRunningApplication? {
        NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first { !$0.isTerminated }
            ?? NSWorkspace.shared.runningApplications.first { $0.bundleIdentifier == bundle && !$0.isTerminated }
    }

    // A rect for the log (never a crash on a value that isn't a number).
    nonisolated static func said(_ r: CGRect) -> String { String(format: "%.0f,%.0f %.0f×%.0f", r.minX, r.minY, r.width, r.height) }

    // Windows that can never be a quick window (the host's own).
    var excluded: () -> Set<Int> = { [] }

    var unseen: () -> Set<Int> = { [] } // the host's out of sight (HostEngine)
    // The Desktops a window is on (nil: not known), and whether one of them is shown.
    var spaces: (Int) -> [UInt64]? = { _ in nil }
    var isShown: (Int) -> Bool? = { _ in nil }

    // Which listed window is the one made: that size (2 points), at that place first, else the newest (Stage Manager
    // places a new window as it likes).
    nonisolated static func pick(_ candidates: [(number: Int, rect: CGRect)], frame: CGRect) -> (Int, CGRect)? {
        let sized = candidates.filter { abs($0.rect.width - frame.width) <= 2 && abs($0.rect.height - frame.height) <= 2 }
        // (The newest of those too: one Safari brought back from its last session lay at the very same place, and got the bar.)
        let exact = sized.filter { abs($0.rect.minX - frame.minX) <= 2 }
        return (exact.isEmpty ? sized : exact).max { $0.number < $1.number }.map { ($0.number, $0.rect) }
    }

    // The pid whose window is a quick window's in front with the keys: its id (⌘O's), nil: none.
    func front(appPid: pid_t?) -> String? {
        guard let appPid, !bars.isEmpty else { return nil }
        let list = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []
        let unseen = unseen()
        guard let number = list.lazy.filter({ ($0[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == appPid && ($0[kCGWindowLayer as String] as? NSNumber)?.intValue == 0 })
            .compactMap({ $0[kCGWindowNumber as String] as? Int }).first(where: { !unseen.contains($0) }) else { return nil }
        return bars.values.first { $0.window == number }?.quickId
    }

    func refresh(_ bar: QuickBarController) { bar.focus(isFront(bar)) }
    func isFront(_ bar: QuickBarController) -> Bool { front(appPid: NSWorkspace.shared.frontmostApplication?.processIdentifier) == bar.quickId }
    // An app the front one for a window of its, none moved (false: there's no call for it); that window its key one, `alone`, or
    // the app the front one with all it has.
    var becomesFront: (pid_t, Int) -> Bool = { _, _ in false }
    var takesKeys: (_ pid: pid_t, _ window: Int, _ alone: Bool) -> Void = { _, _, _ in }

    // ---- its app and the Spaces: each bar ordered and told its focus again ----

    private func watch() {
        guard observers.isEmpty, !harness else { return }
        let center = NSWorkspace.shared.notificationCenter
        for name in [NSWorkspace.didActivateApplicationNotification, NSWorkspace.didHideApplicationNotification, NSWorkspace.didUnhideApplicationNotification, NSWorkspace.activeSpaceDidChangeNotification] {
            observers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.changed() }
            })
        }
        monitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown]) { [weak self] _ in
            DispatchQueue.main.async { MainActor.assumeIsolated { self?.pressedElsewhere(); self?.changed() } }
        }
    }

    private func unwatch() {
        for o in observers { NSWorkspace.shared.notificationCenter.removeObserver(o) }
        observers = []
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil
    }

    private func pressedElsewhere() { for bar in bars.values { bar.pressedElsewhere() } }

    private func changed() {
        for bar in bars.values {
            bar.stir()
            bar.orderAbove()
            bar.staysAbove()
            refresh(bar)
            if bar.stale { bar.readsAgain() }
        }
        // (Which window has the keys may have changed without an app's activation: ⌘O's hold looked at again.)
        onWindows?(windows)
    }
}
