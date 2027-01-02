// Picture in picture's floating panel (PipPanel.swift; docs/PICTURE-IN-PICTURE.md), off screen with its real page
// (dist/app/pip.html): the panel's kind (non-activating, never key, floating, every Space and other apps' full-screen
// Spaces), made at the core's first `pip` push and let go of when its page says it's gone, frames before its page is
// ready dropped and its state kept for it, and the trackpad's magnify on it given to its page as a scale (what WebKit
// gives a page while the view's own magnification is off: said here first); its pinch tap's decision (a
// magnify that began over it is its own, whichever app is in front: PipGestureTap.swift) and a record it took told to
// its page; its place kept for the next one; the facts said to the core for whether Margin's windows are seen
// (ShellHostedGlue `presenceFront`).

import AppKit
import WebKit

private func spin(_ seconds: TimeInterval, until test: () -> Bool = { false }) {
    let end = Date().addingTimeInterval(seconds)
    while Date() < end, !test() { RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
}

/// A magnify of the trackpad (`magnification`, `phase` as CGGesturePhase: 1 began, 2 changed, 4 ended), as AppKit
/// makes one from the window server's gesture event.
private func magnifyEvent(_ magnification: Double, phase: Int64) -> NSEvent? {
    guard let e = CGEvent(source: nil), let type = CGEventType(rawValue: 29) else { return nil }
    e.type = type
    e.setIntegerValueField(CGEventField(rawValue: 110)!, value: 8) // (the gesture's kind: magnify)
    e.setDoubleValueField(CGEventField(rawValue: 113)!, value: magnification)
    e.setIntegerValueField(CGEventField(rawValue: 132)!, value: phase)
    guard let ns = NSEvent(cgEvent: e), ns.type == .magnify else { return nil }
    return ns
}

@MainActor func pipPanelTests() {
    pipPanelKind()
    pipGestureDecision()
    pipPresenceFront()
    pipPresencePreparing()
    pipPanelPage()
}

/// A gesture record as the window server makes one (`kind` 8 magnify, 5 rotate; `phase` 1 began, 2 changed, 4 ended).
private func gestureRecord(kind: Int64, step: Double, phase: Int64) -> CGEvent? {
    guard let e = CGEvent(source: nil), let type = CGEventType(rawValue: PipGesture.gestureType) else { return nil }
    e.type = type
    e.setIntegerValueField(PipGesture.kindField, value: kind)
    e.setDoubleValueField(PipGesture.magnifyField, value: step)
    e.setIntegerValueField(PipGesture.phaseField, value: phase)
    return e
}

private func pipGestureDecision() {
    let m = PipGesture.magnify, r = PipGesture.rotate
    check("swipe tap: the Dock's own, sideways alone: on its way, ended, given up", DockSwipe.step(kind: 23, motion: 1, phase: 1) == .moves && DockSwipe.step(kind: 23, motion: 1, phase: 2) == .moves && DockSwipe.step(kind: 23, motion: 1, phase: 4) == .ends(givenUp: false)
          && DockSwipe.step(kind: 23, motion: 1, phase: 8) == .ends(givenUp: true) && DockSwipe.step(kind: 23, motion: 1, phase: 128) == nil && DockSwipe.step(kind: 23, motion: 2, phase: 1) == nil && DockSwipe.step(kind: 8, motion: 1, phase: 1) == nil)
    let left = DesktopKey(code: 123, flags: 0x840000), right = DesktopKey(code: 124, flags: 0x840000)
    check("swipe tap: the keys to the next Desktop: as macOS has them, only where there is one", DesktopKey.all(saved: nil, left: true, right: true) == [left, right] && DesktopKey.all(saved: ["79": ["enabled": true]], left: true, right: false) == [left] && DesktopKey.all(saved: nil, left: false, right: false).isEmpty)
    check("swipe tap: ...turned off, or others set", DesktopKey.all(saved: ["79": ["enabled": false], "81": ["enabled": 1, "value": ["type": "standard", "parameters": [65535, 124, 0x980000]] as [String: Any]]], left: true, right: true) == [DesktopKey(code: 124, flags: 0x980000)])
    check("swipe tap: Mission Control's own key, turned off or another", DesktopKey.row(saved: nil) == [DesktopKey(code: 126, flags: 0x840000)] && DesktopKey.row(saved: ["32": ["enabled": false]]).isEmpty
          && DesktopKey.row(saved: ["32": ["enabled": 1, "value": ["type": "standard", "parameters": [65535, 46, 0x100000]] as [String: Any]]]) == [DesktopKey(code: 46, flags: 0x100000)])
    check("swipe tap: into Mission Control: up and down alone", DockSwipe.step(kind: 23, motion: 2, phase: 2, along: DockSwipe.upright) == .moves && DockSwipe.step(kind: 23, motion: 1, phase: 2, along: DockSwipe.upright) == nil)
    let fingers = Fingers()
    check("swipe tap: the fingers: how far they are while they're down, their first moment told once", fingers.now == nil && fingers.at(.moves, 0) && fingers.now == 0 && !fingers.at(.moves, -0.4) && fingers.now == -0.4
          && !fingers.at(.ends(givenUp: false), -0.9) && fingers.now == nil && fingers.at(.moves, 0.1) && !fingers.at(.moves, .nan) && fingers.now == nil)
    check("pip pinch tap: a magnify that begins over it is its own", PipGesture.take(kind: m, phase: 1, over: true, pinching: false) == (true, true))
    check("pip pinch tap: one that begins elsewhere goes on to the app in front", PipGesture.take(kind: m, phase: 1, over: false, pinching: false) == (false, false))
    check("pip pinch tap: its own until it ends, the fingers off it or not", PipGesture.take(kind: m, phase: 2, over: false, pinching: true) == (true, true)
          && PipGesture.take(kind: m, phase: 4, over: false, pinching: true) == (true, false) && PipGesture.take(kind: m, phase: 8, over: false, pinching: true) == (true, false))
    check("pip pinch tap: one going on with no beginning seen: its own over it", PipGesture.take(kind: m, phase: 2, over: true, pinching: false) == (true, true)
          && PipGesture.take(kind: m, phase: 2, over: false, pinching: false) == (false, false))
    check("pip pinch tap: the rotate that comes with its fingers taken too, never another's",
          PipGesture.take(kind: r, phase: 2, over: true, pinching: true) == (true, true) && PipGesture.take(kind: r, phase: 2, over: true, pinching: false) == (false, false))
    check("pip pinch tap: any other gesture record goes on", PipGesture.take(kind: 61, phase: 0, over: true, pinching: true) == (false, true)
          && PipGesture.take(kind: 6, phase: 2, over: true, pinching: false) == (false, false))
}

private func pipPresenceFront() {
    let hosted: Set<pid_t> = [200]
    let f = { (pid: pid_t, bundle: String?, regular: Bool) in
        Shell.presenceFront(frontPid: pid, ownPid: 100, hostedPids: hosted, hostedBundles: ["com.apple.Notes"], bundle: bundle, regular: regular)
    }
    check("pip presence: Margin in front", f(100, "com.unibox.margin", true) == "margin")
    check("pip presence: an app Margin hosts, or one it's opening, in front: in Margin still", f(200, "com.apple.Safari", false) == "hosted" && f(300, "com.apple.Notes", true) == "hosted")
    check("pip presence: another Dock app in front: the person left Margin", f(400, "com.apple.finder", true) == "app")
    check("pip presence: a panel app's (no Dock icon) over Margin: not left", f(500, "com.raycast.macos", false) == "panel")
}

// Whether Margin is placing a hosted window (ShellHostedGlue: a host preparing) said with the facts, and said again
// when only it changes: the core holds a Space left for a moment then as Margin's own doing (pip.rs `Presence`).
@MainActor private func pipPresencePreparing() {
    let library = Library.open(dataRoot: tempFolder("pip-presence"), background: false)
    let session = HostedSession(library: library, engine: StubLaunchEngine(), links: FakeHostedLinks())
    session.presence(front: "hosted", shown: [1])
    let told = session.presenceTold
    session.presence(front: "hosted", shown: [], preparing: true)
    session.presence(front: "hosted", shown: [], preparing: true)
    check("pip presence: Margin placing a hosted window said, once", session.presenceTold == told + 1, "\(session.presenceTold - told)")
    session.presence(front: "hosted", shown: [], preparing: false)
    check("pip presence: the placing over said again, the rest the same", session.presenceTold == told + 2, "\(session.presenceTold - told)")
}

@MainActor private func pipPanelKind() {
    let panel = PipPanel()
    check("pip panel: non-activating and borderless", panel.styleMask.contains(.nonactivatingPanel) && panel.styleMask.contains(.borderless))
    check("pip panel: never key nor main", !panel.canBecomeKey && !panel.canBecomeMain)
    check("pip panel: above normal windows", panel.level == .floating && panel.level.rawValue > FrontMechanism.raised.rawValue)
    check("pip panel: in every Space and over other apps' full-screen windows, out of the window cycle",
          panel.collectionBehavior.isSuperset(of: [.canJoinAllSpaces, .canJoinAllApplications, .fullScreenAuxiliary, .ignoresCycle]))
    check("pip panel: not hidden when Margin isn't active", !panel.hidesOnDeactivate && !panel.isOpaque && panel.hasShadow)
}

@MainActor private func pipPanelPage() {
    // First what the panel rests on: a web view with its magnification off gives its page nothing of a pinch.
    let window = NSWindow(contentRect: NSRect(x: -20000, y: -20000, width: 320, height: 200), styleMask: [.borderless], backing: .buffered, defer: false)
    final class Heard: NSObject, WKScriptMessageHandler {
        var said: [String] = []
        func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { said.append("\(m.body)") }
    }
    let heard = Heard()
    let conf = WKWebViewConfiguration()
    conf.userContentController.add(heard, name: "heard")
    let plain = WKWebView(frame: NSRect(x: 0, y: 0, width: 320, height: 200), configuration: conf)
    plain.allowsMagnification = false
    window.contentView = plain
    plain.loadHTMLString("<script>for (const t of ['gesturestart','gesturechange','gestureend']) addEventListener(t, () => webkit.messageHandlers.heard.postMessage(t))</script><p>x</p>", baseURL: nil)
    var loaded = false
    spin(5, until: {
        plain.evaluateJavaScript("document.readyState === 'complete'") { v, _ in loaded = (v as? Bool) == true }
        return loaded
    })
    if let began = magnifyEvent(0.1, phase: 1), let changed = magnifyEvent(0.2, phase: 2), let ended = magnifyEvent(0, phase: 4) {
        for e in [began, changed, ended] { plain.magnify(with: e) }
        spin(0.5)
        // (Said, not checked: WebKit gave the page none on 2026-12-05's first runs and all three in the evening's, on the
        // same Mac. The panel passes its pinch itself either way, and in use the magnify never reaches the view at all:
        // PipGestureTap.swift.)
        print("  (pip panel: a web view with its magnification off gave its page \(heard.said.isEmpty ? "no gesture events" : "\(heard.said)") for a magnify sent to it)")
    } else {
        check("pip panel: a magnify event made for the check", false)
    }

    let pages = OverlayPages(root: testAppRoot)
    let pip = PipPanelController(pages: pages, harness: true)
    var performed: [String] = []
    pip.perform = { name, _ in performed.append(name) }
    // A frame or a close with no page: nothing made.
    pip.push(#"{"type":"pipFrame","key":true,"ts":0,"seq":1,"width":320,"height":180,"codec":"avc1.42e028","data":"AAAA"}"#)
    pip.push(#"{"type":"pip","pip":null}"#)
    check("pip panel: nothing made for a frame or a close with no picture in picture", pip.panel == nil && pip.webView == nil)
    // Its first `pip`: the panel and its page made, the state kept until the page is ready, then told; the page shows
    // the panel and puts it at its box.
    pip.push(#"{"type":"pip","pip":{"id":3,"title":"A film","host":"video.example","manual":false,"playing":true,"aspect":1.7777}}"#)
    check("pip panel: made at the first picture in picture", pip.panel != nil && pip.webView != nil)
    spin(10, until: { pip.isShown && pip.framesSet > 0 })
    check("pip panel: its page loaded, told what it is, shown and put at its box", pip.isShown && pip.framesSet > 0 && pip.pushed.contains { $0.hasPrefix(#"{"type":"pip","#) }, "\(pip.pushed) \(pip.framesSet)")
    check("pip panel: its page's glass (the system's appearance on)", (pip.webView?.value(forKey: OverlaySystemAppearance.getter) as? Bool) == true || ProcessInfo.processInfo.operatingSystemVersion.majorVersion < 26)

    // The trackpad's magnify on it: its page told a scale since it began, never WebKit's own zoom.
    if let view = pip.webView, let began = magnifyEvent(0.25, phase: 1), let changed = magnifyEvent(0.2, phase: 2), let ended = magnifyEvent(0, phase: 4) {
        let before = pip.framesSet
        for e in [began, changed, ended] { view.magnify(with: e) }
        let pinches = pip.pushed.filter { $0.hasPrefix(#"{"type":"pipPinch""#) }
        check("pip panel: a pinch on it told to its page, began to ended", pinches.count == 3 && pinches.first?.contains(#""phase":"began""#) == true && pinches.last?.contains(#""phase":"ended""#) == true, "\(pip.pushed.suffix(4))")
        check("pip panel: as a scale since it began", pinches.first?.contains(#""scale":1.25"#) == true && pinches.dropFirst().first?.contains(#""scale":1.5"#) == true, "\(pinches)")
        check("pip panel: WebKit's own zoom untouched", view.magnification == 1)
        spin(5, until: { pip.framesSet > before + 2 })
        check("pip panel: its page resized it (the panel put at its new box)", pip.framesSet > before + 2, "\(pip.framesSet - before)")
    } else {
        check("pip panel: a magnify event made for the pinch", false)
    }

    // A magnify its pinch tap took (the window server's record, copied off its thread): told to its page as a scale.
    if let began = gestureRecord(kind: 8, step: 0.5, phase: 1), let ended = gestureRecord(kind: 8, step: 0, phase: 4) {
        let before = pip.pushed.filter { $0.hasPrefix(#"{"type":"pipPinch""#) }.count
        pip.tapped(began)
        pip.tapped(ended)
        let pinches = pip.pushed.filter { $0.hasPrefix(#"{"type":"pipPinch""#) }.dropFirst(before)
        check("pip panel: a pinch its tap took told to its page, as a scale", pinches.count == 2 && pinches.first?.contains(#""phase":"began""#) == true
              && pinches.first?.contains(#""scale":1.5"#) == true && pinches.last?.contains(#""phase":"ended""#) == true, "\(pinches)")
        check("pip panel: said as its tap's", pip.pinchedBy?.hasPrefix("its tap") == true, pip.pinchedBy ?? "none")
    } else {
        check("pip panel: a gesture record made for the tap", false)
    }

    // A theme's look, light on a dark Mac or the other way: the panel is that for its page's glass, colours and `light-dark()`.
    do {
        let shade = Dictionary(uniqueKeysWithValues: OwnLook.needed.map { ($0, "#808080" as Any) })
        func look(_ mode: String?) -> OwnLook? { OwnLook(["theme": "t", "mode": mode ?? NSNull(), "light": shade, "dark": shade] as JSONObject) }
        pip.look = look("light")
        let light = pip.panel?.appearance?.name, told = pip.pushed.last { $0.hasPrefix(#"{"type":"pipLook""#) } != nil
        pip.look = look("dark")
        let dark = pip.panel?.appearance?.name
        pip.look = look(nil)
        check("pip panel: as light or dark as the theme's look says, told to its page", light == .aqua && dark == .darkAqua && pip.panel?.appearance == nil && told, "\(light?.rawValue ?? "-") \(dark?.rawValue ?? "-")")
        pip.look = nil
    }

    // Its place kept for the next one: its page's word kept as said, and given back in its `hello`.
    let suite = testSuite("pip")
    pip.defaults = UserDefaults(suiteName: suite)
    pip.pageSaid("place", ["place": ["area": [0, 25, 1512, 870], "corner": "tl", "at": ["x": 300, "y": 40], "width": 520]])
    let hello = pip.pageHello()
    check("pip panel: its place kept and given back to its page", hello.contains(#""place""#) && hello.contains(#""corner":"tl""#) && hello.contains(#""width":520"#), hello)
    pip.pageSaid("place", ["place": "x"])
    check("pip panel: a place that isn't one: the last kept", pip.pageHello().contains(#""corner":"tl""#))
    UserDefaults.standard.removePersistentDomain(forName: suite)
    pip.defaults = nil

    // Its buttons go to the session; its close: its page says it's gone, and the panel and its page are let go of.
    pip.webView?.evaluateJavaScript("document.querySelector('[m-pip-skip=\"10\"]').click()") { _, _ in }
    spin(3, until: { performed.contains("pip.skip") })
    check("pip panel: its buttons to the session", performed.contains("pip.skip"), "\(performed)")
    pip.push(#"{"type":"pip","pip":null}"#)
    spin(5, until: { pip.panel == nil })
    check("pip panel: gone with its picture in picture: nothing of it kept", pip.panel == nil && pip.webView == nil && !pip.isShown)
}
