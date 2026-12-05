// Picture in picture's floating panel (PipPanel.swift; docs/PICTURE-IN-PICTURE.md), off screen with its real page
// (dist/app/pip.html): the panel's kind (non-activating, never key, floating, every Space and other apps' full-screen
// Spaces), made at the core's first `pip` push and let go of when its page says it's gone, frames before its page is
// ready dropped and its state kept for it, and the trackpad's magnify on it given to its page as a scale (WebKit gives a
// page no gesture events while the view's own magnification is off: checked here first).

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
    pipPanelPage()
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
        check("pip panel: a web view's page gets no gesture events while its magnification is off (why the panel passes the pinch)", heard.said.isEmpty, "\(heard.said)")
    } else {
        check("pip panel: a magnify event made for the check", false)
    }

    let pages = OverlayPages(root: URL(fileURLWithPath: "../../dist/app"))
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

    // Its buttons go to the session; its close: its page says it's gone, and the panel and its page are let go of.
    pip.webView?.evaluateJavaScript("document.querySelector('[m-pip-skip=\"10\"]').click()") { _, _ in }
    spin(3, until: { performed.contains("pip.skip") })
    check("pip panel: its buttons to the session", performed.contains("pip.skip"), "\(performed)")
    pip.push(#"{"type":"pip","pip":null}"#)
    spin(5, until: { pip.panel == nil })
    check("pip panel: gone with its picture in picture: nothing of it kept", pip.panel == nil && pip.webView == nil && !pip.isShown)
}
