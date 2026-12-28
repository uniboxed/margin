// Picture in picture's floating panel (docs/PICTURE-IN-PICTURE.md): only the panel. What it shows, where it goes, its
// size, its motion and its look are its page's (app/shared/host/pip.ts with app/shared/ui/pip.ts and pip-motion.ts);
// when it starts and ends is margin-core's (session/pip.rs), whose pushes for it (`pip`, `pipFrame`) Margin's windows
// pass here instead of to their own page (MarginWindowController.push).
//
// - **The panel**: borderless, non-activating (a press on it never activates Margin nor takes the keys from the app in
//   front), never key, above normal windows (`.floating`), in every Space and over other apps' full-screen windows
//   (`canJoinAllSpaces`, `canJoinAllApplications`, `fullScreenAuxiliary`), out of the window cycle, and `stationary`:
//   a window of Margin's on every Space, it made Margin the app in front on a Desktop with no other window, and macOS
//   went back to Margin's own from there (27.3, 2026-12-23); a stationary one doesn't count so, and stays where it is in
//   Mission Control. Its shadow the window server's, from its page's rounded shape.
// - **Its page**: a transparent web view of Margin's (the windows' configuration and process: OverlayPages), its system
//   appearance on (its glass). Made at the first `pip` push, let go of when its page says it's gone (`shown` false):
//   nothing of it is kept while there's no picture in picture.
// - **What it says** (OverlayPageOwner): `hello` (each display's visible frame, top left of the main display, the one
//   Margin's window is on first), `frame` (the panel put there), `shown`, `perform` (the person's buttons, `pip.*`, for
//   the session), `ready`, `log`.
// - **What it's told**, besides the core's pushes: the displays changed (`pipScreens`); the trackpad's magnify on it as
//   a scale since it began (`pipPinch`: WebKit gives a web view's page no gesture events while its own magnification is
//   off, and it is: OverlayPages; and the magnify never reaches the panel itself, which isn't key, nor Margin when
//   another app is in front: its own tap takes it, PipGestureTap.swift), the trackpad's scroll phases (`wheelPhase`),
//   and where the pointer is on it
//   (`pipHover`: WebKit's :hover follows no move in a window that isn't key, and this one never is), and a press on
//   it, its drags and its release with the pointer's place on screen (`pipDrag`: the panel moves under the pointer, and
//   WebKit's screen coordinates aren't the window server's).
// - **Its place kept**: where it rested last (its page's `place`), in Margin's own defaults (`pipPlace`), given to its
//   page in `hello` for the next one (Arc keeps its own: `LastPiPPosition`).

import AppKit
import WebKit

final class PipPanel: NSPanel {
    static let level = NSWindow.Level.floating
    static let behavior: NSWindow.CollectionBehavior = [.canJoinAllSpaces, .canJoinAllApplications, .stationary, .fullScreenAuxiliary, .ignoresCycle]

    init() {
        super.init(contentRect: NSRect(x: 0, y: 0, width: 320, height: 180), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = true
        level = Self.level
        collectionBehavior = Self.behavior
        animationBehavior = .none
        hidesOnDeactivate = false
        isReleasedWhenClosed = false
        isExcludedFromWindowsMenu = true
        becomesKeyOnlyIfNeeded = true
        isMovable = false
    }

    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

@MainActor
final class PipPanelController: NSObject, OverlayPageOwner {
    private let pages: OverlayPages
    private let harness: Bool
    /// The person's buttons (`pip.*` and their argument), for the session.
    var perform: ((String, JSONObject) -> Void)?
    /// The display it opens on: Margin's window's (nil: the main one).
    var homeScreen: () -> NSScreen? = { nil }

    private(set) var panel: PipPanel?
    private(set) var webView: OverlayWebView?
    private var ready = false
    // What the core said before its page was ready: its last `pip` push (frames are dropped then: its page asks for a
    // key frame once it decodes).
    private var waiting: String?
    private var screenObserver: Any?
    // (The tests read these.)
    private(set) var pushed: [String] = [] // the types told to its page, the last 50
    private(set) var framesSet = 0
    private(set) var isShown = false
    private var pinchScale: Double = 1
    // The pinch's way in (PipGestureTap.swift): its tap while Accessibility is granted, Margin's own events while it's
    // the active app; how the last pinch came (the tests read it).
    private var gestureTap: PipGestureTap?
    private var magnifyMonitor: Any?
    private(set) var pinchedBy: String?
    private var pinchSaid = false
    /// The theme's look for it (OwnLook.swift): in its page's `hello`, and told as it changes (`pipLook`).
    var look: OwnLook? {
        didSet {
            guard look?.json != oldValue?.json else { return }
            panel?.appearance = look?.appearance
            if ready { tell(#"{"type":"pipLook","look":\#(look?.json ?? "null")}"#) }
        }
    }
    /// Where its place is kept (nil: nowhere, a test's).
    var defaults: UserDefaults? = .standard
    static let placeKey = "pipPlace"

    init(pages: OverlayPages, harness: Bool = false) {
        self.pages = pages
        self.harness = harness
        if harness { defaults = nil }
    }

    // ---- the core's word ----

    /// A push of the core's for it (`pip`, `pipFrame`).
    func push(_ json: String) {
        let gone = json == #"{"type":"pip","pip":null}"#
        if webView == nil {
            guard !gone, json.hasPrefix(#"{"type":"pip","#) else { return } // (a frame or a close with no page: nothing)
            make()
        }
        guard ready else {
            if json.hasPrefix(#"{"type":"pip","#) { waiting = json }
            return
        }
        tell(json)
    }

    private func tell(_ json: String) {
        guard let webView else { return }
        let type = json.hasPrefix(#"{"type":"pipFrame""#) ? "pipFrame" : String(json.prefix(120))
        pushed.append(type)
        if pushed.count > 50 { pushed.removeFirst(pushed.count - 50) }
        webView.callAsyncJavaScript("marginPip.receive(m)", arguments: ["m": json], in: nil, in: .page) { result in
            if case .failure(let error) = result { Diagnostics.warn("picture in picture: a push into its page failed: \(error.localizedDescription)") }
        }
    }

    // ---- the panel ----

    private func make() {
        let panel = PipPanel()
        if harness { panel.setFrameOrigin(NSPoint(x: -30000, y: -30000)) }
        let webView = pages.makeWebView(size: panel.frame.size)
        webView.autoresizingMask = [.width, .height]
        // (A press on it is the page's, never the panel's key: it never takes the keys from the app in front.)
        webView.needsKeyForPress = { false }
        webView.onMagnify = { [weak self] event in self?.magnified(event, by: "its panel's own view") ?? false }
        webView.onScrollPhase = { [weak self] name in self?.tell(#"{"type":"wheelPhase","phase":"\#(name)"}"#) }
        webView.onPointer = { [weak self] p in
            guard let p else { self?.tell(#"{"type":"pipHover"}"#); return }
            self?.tell(#"{"type":"pipHover","x":\#(Double(p.x)),"y":\#(Double(p.y))}"#)
        }
        webView.onPress = { [weak self] phase, at, p in
            self?.tell(#"{"type":"pipDrag","phase":"\#(phase)","x":\#(Double(at.x)),"y":\#(Double(at.y)),"lx":\#(Double(p.x)),"ly":\#(Double(p.y))}"#)
        }
        pages.bridge.register(webView, self)
        let said = OverlaySystemAppearance.set(true, for: webView)
        if said != "on" { Diagnostics.note("picture in picture: system appearance \(said) (its plain look)") }
        // (With that on and the Mac dark, WebKit draws `color-scheme: light` dark all the same: a light space's buttons were dark.)
        panel.appearance = look?.appearance
        panel.contentView = webView
        self.panel = panel
        self.webView = webView
        ready = false
        pages.ready { [weak webView] in webView?.load(URLRequest(url: OverlaySchemeHandler.pipPage)) }
        screenObserver = NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.screensChanged() }
        }
        startPinch()
        Diagnostics.note("picture in picture: its panel made")
    }

    // Its pinch's ways in (PipGestureTap.swift): its tap (Accessibility), and Margin's own events while it's the active
    // app (a magnify AppKit gives Margin's key window only: taken here when the pointer is over the panel).
    private func startPinch() {
        if !harness {
            if PipGestureTap.allowed {
                let tap = PipGestureTap(said: { line in DispatchQueue.main.async { MainActor.assumeIsolated { Diagnostics.note(line) } } }, heard: { [weak self] record in
                    DispatchQueue.main.async { MainActor.assumeIsolated { self?.tapped(record) } }
                })
                gestureTap = tap
                tap.start()
            } else {
                Diagnostics.note("picture in picture: no pinch tap (Accessibility isn't granted): a pinch on it works only while Margin is the active app")
            }
        }
        magnifyMonitor = NSEvent.addLocalMonitorForEvents(matching: .magnify) { [weak self] event in
            let phase = event.phase, step = Double(event.magnification)
            let taken = MainActor.assumeIsolated { () -> Bool in
                guard let self, let panel = self.panel, panel.isVisible, panel.frame.contains(NSEvent.mouseLocation) else { return false }
                self.pinched(phase: Self.phaseName(phase), step: step, by: "Margin's own events")
                return true
            }
            return taken ? nil : event
        }
    }

    private func stopPinch() {
        gestureTap?.stop()
        gestureTap = nil
        if let magnifyMonitor { NSEvent.removeMonitor(magnifyMonitor) }
        magnifyMonitor = nil
    }

    /// A magnify its tap took (the window server's record's phase and step), on the main thread.
    func tapped(_ record: PipGesture.Record) {
        pinched(phase: PipGesture.began(record.phase) ? "began" : PipGesture.over(record.phase) ? "ended" : "changed", step: record.step, by: "its tap")
    }
    func tapped(_ event: CGEvent) { tapped(PipGesture.Record(event)) }

    nonisolated static func phaseName(_ phase: NSEvent.Phase) -> String {
        if phase.contains(.began) { return "began" }
        if phase.contains(.ended) || phase.contains(.cancelled) { return "ended" }
        return "changed"
    }

    /// Its panel and page let go of (its page said it's gone).
    private func takeDown() {
        stopPinch()
        if let webView {
            pages.bridge.unregister(webView)
            pages.forget(webView)
            webView.onMagnify = nil
            webView.onScrollPhase = nil
            webView.onPointer = nil
            webView.onPress = nil
        }
        if let screenObserver { NotificationCenter.default.removeObserver(screenObserver) }
        screenObserver = nil
        panel?.orderOut(nil)
        panel?.contentView = nil
        panel?.close()
        panel = nil
        webView = nil
        ready = false
        waiting = nil
        isShown = false
        Diagnostics.note("picture in picture: its panel let go of")
    }

    /// Each display's visible frame (top left of the main display: `[x, y, width, height]`), its home display first.
    func screenRects() -> [[Double]] {
        var list = NSScreen.screens
        if let first = homeScreen() ?? NSScreen.main, let i = list.firstIndex(of: first) { list.insert(list.remove(at: i), at: 0) }
        return list.map { s in
            let r = ScreenGeometry.appKitRect(s.visibleFrame)
            return [Double(r.minX), Double(r.minY), Double(r.width), Double(r.height)]
        }
    }

    private func screensChanged() {
        guard ready, let text = jsonString(["type": "pipScreens", "screens": screenRects()]) else { return }
        tell(text)
    }

    // The trackpad's magnify on it: a scale since it began, and where the fingers are on screen.
    private func magnified(_ event: NSEvent, by: String) -> Bool {
        pinched(phase: Self.phaseName(event.phase), step: Double(event.magnification), by: by)
        return true
    }

    private func pinched(phase: String, step: Double, by: String) {
        guard ready else { return }
        if phase == "began" { pinchScale = 1; pinchSaid = false }
        pinchedBy = by
        // (Which way each pinch came, once a pinch: the window server gives a gesture to the app in front, AppKit to its
        // key window only, PipGestureTap.swift.)
        if !pinchSaid {
            pinchSaid = true
            let front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "?"
            Diagnostics.note("picture in picture: a pinch on it, by \(by) (the app in front: \(front))")
        }
        pinchScale = max(0.05, min(20, pinchScale * (1 + step)))
        let at = ScreenGeometry.topLeftPoint(NSEvent.mouseLocation)
        tell(#"{"type":"pipPinch","phase":"\#(phase)","scale":\#(pinchScale),"x":\#(Double(at.x)),"y":\#(Double(at.y))}"#)
        if phase == "ended" { pinchSaid = false }
    }

    // ---- its page's word (OverlayPageOwner) ----

    func pageHello() -> String {
        var hello: JSONObject = ["screens": screenRects()]
        if let text = defaults?.string(forKey: Self.placeKey), let place = try? JSONSerialization.jsonObject(with: Data(text.utf8)) { hello["place"] = place }
        if let look, let said = try? JSONSerialization.jsonObject(with: Data(look.json.utf8)) { hello["look"] = said }
        return jsonString(hello) ?? #"{"screens":[]}"#
    }

    /// The theme's package, for its type (its page's look).
    func pageTheme(_ id: String) -> String? { OwnFonts.package(id) }

    func pageSend(type: String, payload: JSONObject) async throws -> JSONObject { ["ok": false, "error": "not a request of this page"] }

    func pageSaid(_ op: String, _ body: JSONObject) {
        switch op {
        case "ready":
            ready = true
            if let waiting { self.waiting = nil; tell(waiting) }
        case "frame":
            guard let panel, let r = body["rect"] as? [Any], r.count == 4, let x = num(r[0]), let y = num(r[1]), let w = num(r[2]), let h = num(r[3]),
                  x.isFinite, y.isFinite, (40...20000).contains(w), (30...20000).contains(h) else { return }
            framesSet += 1
            gestureTap?.publish(CGRect(x: x, y: y, width: w, height: h))
            guard !harness else { return }
            panel.setFrame(ScreenGeometry.appKitRect(CGRect(x: x, y: y, width: w, height: h)), display: true)
            panel.invalidateShadow()
        case "shown":
            let on = body["on"] as? Bool == true
            isShown = on
            if on { if !harness { panel?.orderFrontRegardless() } } else { takeDown() }
        case "place":
            // (Its page's word, kept as it said it: read back by its page, which checks it.)
            guard let place = body["place"] as? JSONObject, let text = jsonString(place), text.utf8.count < 2000 else { return }
            defaults?.set(text, forKey: Self.placeKey)
        case "perform":
            guard let name = body["name"] as? String, name.hasPrefix("pip."), name.count <= 32 else { return }
            perform?(name, body["arg"] as? JSONObject ?? [:])
        case "log":
            if let text = body["text"] as? String { Diagnostics.note("picture in picture's page: \(text.prefix(300))") }
        default:
            break
        }
    }
}
