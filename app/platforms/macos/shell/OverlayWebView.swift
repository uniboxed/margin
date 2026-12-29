// The overlay's page (dist/app/overlay.html, built from app/shared/host/: the UI
// runtime with the app's host, app/shared/ui/host-app.ts) in a web view, and
// its line to the app.
//
// OverlayWebView takes a press without first becoming key (WebKit takes no
// first click by default) and hears the pointer while Margin isn't the active
// app (WebKit's own tracking only while its window is key). Every overlay's
// page shares one configuration: margin-app://app/ serves the app's
// Resources/app/ folder (a fixed origin) with a Content Security Policy that
// allows no network at all (PLAN.md §4), content rules block every web load
// on top, nothing is kept on disk, and nothing but overlay.html loads in it.
//
// OverlayBridge answers the page (webkit.messageHandlers.margin, whose
// postMessage returns a promise of the reply), each web view's to its own
// overlay. What the app pushes in goes as one JSON string
// (marginApp.receive(json)), so nothing in it needs escaping.
//
// From feat/native-panel's PanelWebView, PanelSchemeHandler and PanelBridge.

import AppKit
import WebKit

final class OverlayWebView: WKWebView {
    private var always: NSTrackingArea?
    private var lastMove: TimeInterval = -1
    // A native key equivalent reaches here even while a Margin field owns the keyboard.
    // Reload belongs to the browser underneath, never to this layout's WebView.
    var reloadBrowserTab: ((_ repeating: Bool) -> Bool)?

    static func isBrowserReload(_ event: NSEvent) -> Bool {
        event.type == .keyDown
            && event.modifierFlags.intersection([.command, .shift, .option, .control]) == .command
            && event.charactersIgnoringModifiers?.lowercased() == "r"
    }

    // A field of Margin's has the keys while Margin isn't the active app (its panel key without it: MarginWindowController
    // `takeKeys`): the menu bar is the hosted app's then, so the editing keys (⌘A, ⌘C, ⌘V, ⌘X, ⌘Z, ⇧⌘Z) are sent
    // from here as Margin's own Edit menu sends them (to the first responder: this web view, then its window's undo).
    var takesEditKeys: () -> Bool = { false }

    static func editAction(_ event: NSEvent) -> Selector? {
        guard event.type == .keyDown else { return nil }
        let mods = event.modifierFlags.intersection([.command, .shift, .option, .control])
        switch (event.charactersIgnoringModifiers?.lowercased(), mods) {
        case ("a", .command): return #selector(NSText.selectAll(_:))
        case ("c", .command): return #selector(NSText.copy(_:))
        case ("v", .command): return #selector(NSText.paste(_:))
        case ("x", .command): return #selector(NSText.cut(_:))
        case ("z", .command): return #selector(MarginMenuTarget.undo(_:))
        case ("z", [.command, .shift]): return #selector(MarginMenuTarget.redo(_:))
        default: return nil
        }
    }

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        if Self.isBrowserReload(event), reloadBrowserTab?(event.isARepeat) == true { return true }
        // (Up its own window's responder chain, from its first responder: never another window's, the key one being Margin's
        // panel only by the window server's word.)
        if let action = Self.editAction(event), takesEditKeys(), (window?.firstResponder ?? self).tryToPerform(action, with: self) { return true }
        return super.performKeyEquivalent(with: event)
    }

    // Whether a click on it makes its panel key (Margin's panel becomes key only if needed: `becomesKeyOnlyIfNeeded`).
    // WebKit's own answer is yes, and AppKit's left-mouse-down handling of a non-activating panel then keyed Margin's
    // panel (`_NSShowNonActivatingKeyWindow`, whatever its `canBecomeKey`) and took Margin for active while the hosted app
    // stayed the front one (the screen run of 2026-11-25, its DIAG lines; docs/SIDEBAR-PRESS.md). Its window's answer
    // (MarginWindowController: the core's `keys_stay`, an app shown and no field of Margin's: no; anything else: yes, as
    // before). A field the press focuses takes the keys by the page's word (`takeKeys`), not by the click.
    var needsKeyForPress: () -> Bool = { true }
    override var needsPanelToBecomeKey: Bool { needsKeyForPress() }

    // Picture in picture's panel (PipPanel.swift): the trackpad's magnify given to its owner (true: taken; WebKit gives
    // the page nothing of it while magnification is off) and its scroll's phases (MarginWindowController.wheelPhaseName).
    var onMagnify: ((NSEvent) -> Bool)?
    var onScrollPhase: ((String) -> Void)?
    // A panel's page that's never key (picture in picture's, the quick window's bar; WebKit's own :hover follows no move
    // there, ui/hover-marks.ts): the pointer's moves over it (the page's points, top left) and its leaving (nil)...
    var onPointer: ((CGPoint?) -> Void)?
    // ...and the left button's press, its drags and its release ("began", "moved", "ended"), before WebKit has them: where
    // on screen (top left: the event's own, the window server's, whatever the panel did since) and in the page.
    var onPress: ((_ phase: String, _ screen: CGPoint, _ page: CGPoint) -> Void)?

    /// An event's place in the page: points from its top left.
    func pagePoint(_ event: NSEvent) -> CGPoint {
        let p = convert(event.locationInWindow, from: nil)
        return CGPoint(x: p.x, y: isFlipped ? p.y : bounds.height - p.y)
    }

    private func press(_ phase: String, _ event: NSEvent) {
        guard let onPress else { return }
        onPress(phase, event.cgEvent?.location ?? ScreenGeometry.topLeftPoint(NSEvent.mouseLocation), pagePoint(event))
    }

    override func mouseDown(with event: NSEvent) {
        press("began", event)
        super.mouseDown(with: event)
    }

    override func mouseDragged(with event: NSEvent) {
        press("moved", event)
        super.mouseDragged(with: event)
    }

    override func mouseUp(with event: NSEvent) {
        press("ended", event)
        super.mouseUp(with: event)
    }

    override func magnify(with event: NSEvent) {
        if onMagnify?(event) == true { return }
        super.magnify(with: event)
    }

    override func scrollWheel(with event: NSEvent) {
        if let onScrollPhase, event.hasPreciseScrollingDeltas, let name = MarginWindowController.wheelPhaseName(phase: event.phase, momentum: event.momentumPhase) {
            onScrollPhase(name)
        }
        super.scrollWheel(with: event)
    }

    override func mouseExited(with event: NSEvent) {
        onPointer?(nil)
        super.mouseExited(with: event)
    }

    // WebKit's own menu at a right-click where the page has none (Reload, over the sidebar's empty part: it reloaded Margin's
    // own page): only an editing one comes up, over a field or selected words. As on Windows, where none of the engine's does.
    static func keepsMenu(_ menu: NSMenu) -> Bool {
        let ids = menu.items.compactMap { $0.identifier?.rawValue }.filter { $0.hasPrefix("WKMenuItemIdentifier") }
        return ids.isEmpty || ids.contains("WKMenuItemIdentifierCopy") || ids.contains("WKMenuItemIdentifierPaste")
    }

    override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) {
        super.willOpenMenu(menu, with: event)
        guard !Self.keepsMenu(menu) else { return }
        menu.removeAllItems()
        menu.allowsContextMenuPlugIns = false // (macOS adds its AutoFill and Services to what is left)
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func shouldDelayWindowOrdering(for event: NSEvent) -> Bool { true }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let always { removeTrackingArea(always) }
        let area = NSTrackingArea(rect: .zero, options: [.mouseMoved, .mouseEnteredAndExited, .cursorUpdate, .activeAlways, .inVisibleRect], owner: self)
        addTrackingArea(area)
        always = area
    }

    // While the overlay is key, WebKit's own tracking area sends the same move too: once each.
    override func mouseMoved(with event: NSEvent) {
        guard event.timestamp != lastMove else { return }
        lastMove = event.timestamp
        onPointer?(pagePoint(event))
        super.mouseMoved(with: event)
    }
}

// margin-app://app/<file>: a file of the overlay's folder, nothing else.
final class OverlaySchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "margin-app"
    static let page = URL(string: "margin-app://app/overlay.html")!
    static let pipPage = URL(string: "margin-app://app/pip.html")!
    static let quickBarPage = URL(string: "margin-app://app/quick-bar.html")!
    // The one place a window's page may go.
    static func isPage(_ action: WKNavigationAction) -> Bool {
        let url = action.request.url
        return url?.scheme == scheme && url?.host == "app" && url?.path == page.path && action.targetFrame?.isMainFrame == true
    }
    // PLAN.md §4: scripts only Margin's own (this folder), styles adopted or
    // inline, images and fonts from data and blobs (a theme's bundled files),
    // no connections, no frames, nothing posted anywhere.
    static let policy = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'"
    private static let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "png": "image/png"]

    let root: URL
    // The pictures spaces' backgrounds name (M2.9 step 7: BackgroundStore.swift), served at `/background/<id>`.
    let backgrounds: BackgroundStore?
    init(root: URL, backgrounds: BackgroundStore? = nil) {
        self.root = root
        self.backgrounds = backgrounds
    }

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
        // A space's picture: by its id alone (64 hex characters, checked by the core, the file looked up there; no path
        // made of anything in the address), its type the stored one's. A picture is its bytes' hash, so it never changes.
        if url.host == "app", url.path.hasPrefix("/background/") {
            let id = String(url.path.dropFirst("/background/".count))
            let small = url.query == "small"
            guard task.request.httpMethod == nil || task.request.httpMethod == "GET", url.query == nil || small,
                  let found = backgrounds?.file(id: id) else { return refuse(task, url) }
            if small { return sendSmall(task, url, id, found.url) }
            guard let data = try? Data(contentsOf: found.url) else { return refuse(task, url) }
            return send(task, url, data, found.mime)
        }
        // The theme store's pictures (dist/app/pictures/): by plain name in that one folder, each read as it's shown.
        let picture = url.path.hasPrefix("/pictures/")
        let name = url.path.split(separator: "/").last.map(String.init) ?? ""
        let file = (picture ? root.appendingPathComponent("pictures", isDirectory: true) : root).appendingPathComponent(name)
        guard url.host == "app", url.path == (picture ? "/pictures/" : "/") + name, !name.hasPrefix("."),
              let type = picture ? (file.pathExtension == "webp" ? "image/webp" : nil) : Self.types[file.pathExtension],
              task.request.httpMethod == nil || task.request.httpMethod == "GET", let data = try? Data(contentsOf: file) else {
            return refuse(task, url)
        }
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: [
            "Content-Type": type, "Content-Length": String(data.count), "Content-Security-Policy": Self.policy, "Cache-Control": "no-store",
        ])!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) { making.remove(ObjectIdentifier(task)) }

    private func refuse(_ task: any WKURLSchemeTask, _ url: URL) {
        task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: ["Content-Security-Policy": Self.policy])!)
        task.didFinish()
    }

    private func send(_ task: any WKURLSchemeTask, _ url: URL, _ data: Data, _ mime: String) {
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: [
            "Content-Type": mime, "Content-Length": String(data.count), "Content-Security-Policy": Self.policy,
            "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff",
        ])!)
        task.didReceive(data)
        task.didFinish()
    }

    // A card's in the Library (`?small`): the picture made small, off the main thread (every space may have one, and a
    // large photo takes a while to decode) and kept for the next time. A task the page let go of meanwhile isn't answered.
    static let smallSide = 960
    private let smalls = NSCache<NSString, NSData>()
    private var making: Set<ObjectIdentifier> = []
    private func sendSmall(_ task: any WKURLSchemeTask, _ url: URL, _ id: String, _ file: URL) {
        if let kept = smalls.object(forKey: id as NSString) { return send(task, url, kept as Data, Self.kind(kept as Data)) }
        making.insert(ObjectIdentifier(task))
        Task { @MainActor in
            let side = Self.smallSide
            let made = await Task.detached(priority: .userInitiated) {
                (try? Data(contentsOf: file, options: .mappedIfSafe)).flatMap { BackgroundStore.prepare($0, attempts: [(side: side, quality: 0.85)], maxBytes: .max) }
            }.value
            if let made { smalls.setObject(made as NSData, forKey: id as NSString) }
            guard making.remove(ObjectIdentifier(task)) != nil else { return }
            guard let made else { return refuse(task, url) }
            send(task, url, made, Self.kind(made))
        }
    }
    // (One with transparency stays a PNG: BackgroundStore's `prepare`.)
    private static func kind(_ data: Data) -> String { data.first == 0x89 ? "image/png" : "image/jpeg" }
}

// What the page asks of the app (MarginWindowController answers).
protocol OverlayPageOwner: AnyObject {
    // The reply to { op: 'hello' }: the window, the state, the theme (JSON).
    func pageHello() -> String
    // { op: 'send' }: a request for the extension (the reply's body).
    func pageSend(type: String, payload: JSONObject) async throws -> JSONObject
    // Synchronous with receipt, before the closing panel releases its keyboard.
    func pageWillSendTool(_ payload: JSONObject)
    // { op: 'cover' }: the old theme's picture over the page while a switch draws another (ThemeCover.swift).
    func pageCover(_ body: JSONObject, reply: @escaping (Any) -> Void)
    // { op: 'themePackage', id }: a space's theme, read ahead by the page (ui/next-space.ts): its package's JSON, the
    // very text the window is sent when it shows that space; nil: none.
    func pageTheme(_ id: String) -> String?
    // ...with what Margin's build made of it (`[package, clean]`), when it's one of Margin's own (BuiltinThemes `clean`).
    func cleanTheme(_ package: String) -> String?
    // { op: 'appearance', hold }: its window's light or dark kept as it is, or let go.
    func pageHoldsAppearance(_ on: Bool)
    // Everything else ({ op: 'layout' | 'hits' | 'ready' | 'focus' | 'perform' | 'log' }).
    func pageSaid(_ op: String, _ body: JSONObject)
}

// (A page of Margin's with no theme switch of its own, the quick bar's or picture in picture's: no cover.)
extension OverlayPageOwner {
    func pageWillSendTool(_ payload: JSONObject) {}
    func pageCover(_ body: JSONObject, reply: @escaping (Any) -> Void) { reply(false) }
    func pageTheme(_ id: String) -> String? { nil }
    func pageHoldsAppearance(_ on: Bool) {}
    func cleanTheme(_ package: String) -> String? { nil }
}

// The pages' messages, for every overlay's page (one configuration), each to its own overlay.
final class OverlayBridge: NSObject, WKScriptMessageHandlerWithReply {
    private var owners: [ObjectIdentifier: () -> OverlayPageOwner?] = [:]
    // What a page loaded ahead of its window said (its hello), kept until that window takes its words (`hears`).
    private var kept: [ObjectIdentifier: [(WKScriptMessage, @MainActor @Sendable (Any?, String?) -> Void)]] = [:]
    func keeps(_ webView: WKWebView) { kept[ObjectIdentifier(webView)] = [] }
    func hears(_ webView: WKWebView) {
        guard let said = kept.removeValue(forKey: ObjectIdentifier(webView)) else { return }
        for (message, reply) in said { userContentController(webView.configuration.userContentController, didReceive: message, replyHandler: reply) }
    }

    func register(_ webView: WKWebView, _ owner: OverlayPageOwner) {
        owners[ObjectIdentifier(webView)] = { [weak owner] in owner }
    }

    func unregister(_ webView: WKWebView) {
        owners[ObjectIdentifier(webView)] = nil
        kept[ObjectIdentifier(webView)] = nil
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard let body = message.body as? JSONObject, let op = body["op"] as? String else { return replyHandler(nil, "not a message") }
        if let its = message.webView.map(ObjectIdentifier.init), kept[its] != nil { kept[its]?.append((message, replyHandler)); return }
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == OverlaySchemeHandler.scheme,
              let webView = message.webView, let owner = owners[ObjectIdentifier(webView)]?() else { return replyHandler(nil, "no overlay") }
        switch op {
        case "hello":
            StartTrace.mark("its page's script asks for its hello")
            replyHandler(owner.pageHello(), nil)
            StartTrace.mark("its page's hello answered")
        case "send":
            guard let type = body["type"] as? String, (1...64).contains(type.count) else { return replyHandler(nil, "no type") }
            StartTrace.mark("its page's first request")
            let payload = body["payload"] as? JSONObject ?? [:]
            if type == "pageTool" { owner.pageWillSendTool(payload) }
            Task {
                do {
                    let answer = try await owner.pageSend(type: type, payload: payload)
                    replyHandler(jsonString(answer), nil)
                } catch {
                    replyHandler(nil, "no answer from Margin: \(error)")
                }
            }
        case "appearance":
            // ...or for its window to stay in the light or dark it's in, while a space's own theme comes in over the one
            // before (ui/next-space.ts).
            if let hold = body["hold"] as? Bool {
                owner.pageHoldsAppearance(hold)
                return replyHandler(true, nil)
            }
            // The page asks for WebKit's system appearance while something it draws uses the system's materials (a
            // theme whose theme.json says `systemMaterials`: Liquid Glass; Edit Theme Color's panel while it's open),
            // before that one's style sheet is made, and turns it off again (app/shared/host/materials.ts). The
            // answer: on.
            let said = OverlaySystemAppearance.set(body["system"] as? Bool == true, for: webView)
            OverlaySystemAppearance.note(said)
            replyHandler(said.hasPrefix("on"), nil)
        case "cover":
            owner.pageCover(body) { done in replyHandler(done, nil) }
        case "themePackage":
            let text = (body["id"] as? String).flatMap { (1...64).contains($0.count) ? owner.pageTheme($0) : nil }
            replyHandler(text.map { text in owner.cleanTheme(text).map { [text, $0] as Any } ?? text }, nil)
        default:
            owner.pageSaid(op, body)
            replyHandler(nil, nil)
        }
    }
}

// The one configuration every overlay's page is made with.
final class OverlayPages {
    let configuration: WKWebViewConfiguration
    let bridge = OverlayBridge()
    // The content rules (no web loads), once compiled.
    private(set) var rules: WKContentRuleList?
    private var waiting: [() -> Void] = []
    private var compiled = false

    // Every load a web view could make to the web, blocked (the scheme's own files aren't web loads).
    static let rulesJSON = #"""
    [{"trigger":{"url-filter":"^https?:"},"action":{"type":"block"}},
     {"trigger":{"url-filter":"^wss?:"},"action":{"type":"block"}},
     {"trigger":{"url-filter":"^file:"},"action":{"type":"block"}},
     {"trigger":{"url-filter":"^ftp:"},"action":{"type":"block"}}]
    """#

    // This start's JavaScript JIT for Margin's pages (OverlayJIT), as Settings says it (`pageJIT`): "off", "on" (the
    // person's), "unavailable" (WebKit has no switch here) or "failed" (they stopped with it off on this macOS).
    let jit: String
    // The macOS a JIT-off failure is kept for (OverlayJIT `failedKey`): the app's defaults; a test's own.
    var markFailed: (String) -> Void = { UserDefaults.standard.set($0, forKey: OverlayJIT.failedKey) }

    init(root: URL, backgrounds: BackgroundStore? = nil, sharesProcess: Bool = OverlaySharedProcess.allowed, jit want: OverlayJIT.Want = .on) {
        self.sharesProcess = sharesProcess
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.suppressesIncrementalRendering = true
        configuration.setURLSchemeHandler(OverlaySchemeHandler(root: root, backgrounds: backgrounds), forURLScheme: OverlaySchemeHandler.scheme)
        configuration.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "margin")
        configuration.preferences.isElementFullscreenEnabled = false
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        // Issue #14: Margin's own web views draw at the display's rate (WebKit holds an app's web view near 60 fps;
        // Safari and other apps keep their own setting). On by default since 2026-11-16; `defaults write
        // com.unibox.margin MarginOverlayFullFrameRate -bool NO` (then Margin restarted) keeps WebKit's 60 fps.
        // MarginFrameProbe (off unless set) logs how often the page really draws while something moves (TESTING.md).
        if UserDefaults.standard.object(forKey: "MarginOverlayFullFrameRate") as? Bool ?? true {
            Diagnostics.note("overlay frame rate: \(OverlayFrameRate.uncap(configuration.preferences))")
        }
        if UserDefaults.standard.bool(forKey: "MarginFrameProbe") {
            configuration.userContentController.addUserScript(WKUserScript(source: OverlayFrameRate.probe, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: .page))
        }
        // Settings › Tabs, "Use less memory" (on unless turned off): Margin's pages without WebKit's JavaScript JIT, set on
        // the one configuration before any web view is made from it (so for the whole run: Settings says it applies the
        // next time Margin opens).
        switch want {
        case .on: jit = "on"
        case .failed:
            jit = "failed"
            Diagnostics.note("Margin's pages' JavaScript JIT: on (its pages stopped with it off on this macOS before)")
        case .off:
            let said = OverlayJIT.off(configuration)
            jit = said == "off" ? "off" : "unavailable"
            Diagnostics.note("Margin's pages' JavaScript JIT: \(said)")
        }
        self.configuration = configuration
        // (The list WebKit keeps from a launch before, looked up first: compiled only when there's none for these rules,
        // its name the rules' own hash. Compiled at every launch before, the page waited 120-160 ms for it: issue #32.)
        let store = WKContentRuleListStore.default()
        let done: (WKContentRuleList?, Error?, String) -> Void = { [weak self] list, error, how in
            MainActor.assumeIsolated {
                guard let self else { return }
                if let list {
                    self.rules = list
                    configuration.userContentController.add(list)
                } else {
                    Diagnostics.warn("the overlay's content rules didn't compile: \(error?.localizedDescription ?? "?") (the policy alone blocks loads)")
                }
                self.compiled = true
                StartTrace.mark("the pages' content rules \(how)")
                for fn in self.waiting { fn() }
                self.waiting = []
            }
        }
        let id = Self.rulesIdentifier
        store?.lookUpContentRuleList(forIdentifier: id) { found, _ in
            if let found { return done(found, nil, "found as compiled before") }
            guard let store else { return done(nil, nil, "not compiled (no store)") }
            store.compileContentRuleList(forIdentifier: id, encodedContentRuleList: Self.rulesJSON) { list, error in
                done(list, error, "compiled")
                // (The list compiled under the one name of before, gone.)
                if list != nil { store.removeContentRuleList(forIdentifier: Self.formerRulesIdentifier) { _ in } }
            }
        }
    }

    // The rules' name in WebKit's store: theirs, with a hash of their text (FNV-1a, 64 bits), so changed rules are
    // compiled under a new name, never an old list found.
    static let rulesIdentifier: String = {
        var hash: UInt64 = 0xcbf2_9ce4_8422_2325
        for byte in rulesJSON.utf8 {
            hash ^= UInt64(byte)
            hash = hash &* 0x100_0000_01b3
        }
        return "margin-app-no-network-" + String(hash, radix: 16)
    }()
    static let formerRulesIdentifier = "margin-app-no-network"

    // Once the content rules are in place (or failed: the Content Security Policy still holds).
    func ready(_ then: @escaping () -> Void) {
        if compiled { then() } else { waiting.append(then) }
    }

    // The app's own copy of the page (scripts/xcode-add-sources.py puts dist/app there).
    static var appRoot: URL { Bundle.main.resourceURL!.appendingPathComponent("app", isDirectory: true) }

    // Every Margin window's page in one web content process (OverlaySharedProcess): the web views made here and not let
    // go of (`forget`), the one a new web view is related to picked among them. `sharesProcess` false (`defaults write
    // com.unibox.margin MarginSharedPageProcess -bool NO`): a process each, as before.
    let sharesProcess: Bool
    private let live = NSHashTable<WKWebView>.weakObjects()

    // The first window's web view, its page asked for before the window is made: WebKit starts its process meanwhile, most of a
    // start's wait for the page (0.27 s of it, 2026-12-28), while Margin goes on with its session and its window. What the page
    // says before then waits for the window (`OverlayBridge.keeps`). Only for a start that shows one (AppDelegate): never a
    // page made ahead of being opened.
    private var ahead: (view: OverlayWebView, asked: Double?, watch: Ahead)?
    private final class Ahead: NSObject, WKNavigationDelegate {
        let ended: () -> Void
        init(_ ended: @escaping () -> Void) { self.ended = ended }
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
            decisionHandler(OverlaySchemeHandler.isPage(action) ? .allow : .cancel)
        }
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { ended() }
    }
    func loadsAhead(size: NSSize) {
        guard ahead == nil, live.count == 0 else { return }
        // (Stopped before its window has it: let go, and the window makes its own.)
        let view = makeWebView(size: size), watch = Ahead { [weak self] in self?.dropsAhead() }
        view.navigationDelegate = watch
        bridge.keeps(view)
        ahead = (view, nil, watch)
        ready { [weak self, weak view] in
            guard let self, let view, ahead?.view === view else { return }
            StartTrace.mark("its page asked to load, its window still to be made")
            ahead?.asked = ProcessInfo.processInfo.systemUptime
            view.load(URLRequest(url: OverlaySchemeHandler.page))
        }
    }
    // The window's own from here (`asked`: when its page was asked to load; nil: not yet, the window's to ask).
    func takesAhead() -> (view: OverlayWebView, asked: Double?)? {
        defer { ahead = nil }
        return ahead.map { ($0.view, $0.asked) }
    }
    // No window comes of this start after all.
    func dropsAhead() {
        guard let view = ahead?.view else { return }
        ahead = nil
        bridge.unregister(view)
        forget(view)
        view.navigationDelegate = nil
        view.stopLoading()
    }

    func makeWebView(size: NSSize, configuration viewConfiguration: WKWebViewConfiguration? = nil) -> OverlayWebView {
        var chosen = viewConfiguration ?? configuration
        if viewConfiguration == nil, sharesProcess {
            // (Any page not let go of: loaded or not yet, its process running or stopped, WebKit starts it for both.)
            let (shared, said) = OverlaySharedProcess.configuration(configuration, relatedTo: live.allObjects.first)
            if let shared { chosen = shared }
            OverlaySharedProcess.note(said)
        }
        let webView = OverlayWebView(frame: NSRect(origin: .zero, size: size), configuration: chosen)
        live.add(webView)
        webView.setValue(false, forKey: "drawsBackground")
        webView.underPageBackgroundColor = .clear
        webView.allowsMagnification = false
        webView.allowsBackForwardNavigationGestures = false
        #if DEBUG
        webView.isInspectable = true
        #endif
        return webView
    }

    // A web view let go of (its window closed): never the one a new web view is related to.
    func forget(_ webView: WKWebView) { live.remove(webView) }

    // A window's page stopped (its web content process ended: MarginWindowController), `sinceLoad` seconds after it
    // started loading. With the JIT off, twice soon after a load (OverlayJIT `failsAfter`) and Margin starts with it on
    // from then on, on this macOS (`markFailed`): its pages stopping at every start would leave no Settings to turn it
    // back on from. One process is every window's (OverlaySharedProcess), so the stops within `sameStop` of the last
    // count once; a stop later on (macOS taking memory back from a page left alone, say) doesn't count.
    private var stops: [Double] = []
    private(set) var failed = false
    func pageStopped(at now: Double, sinceLoad: Double) {
        guard jit == "off", !failed, sinceLoad < OverlayJIT.soonAfter else { return }
        if let last = stops.last, now - last < OverlayJIT.sameStop { return }
        stops.append(now)
        guard stops.count >= OverlayJIT.failsAfter else { return }
        failed = true
        markFailed(OverlayJIT.build)
        Diagnostics.warn("Margin's pages stopped \(stops.count) times soon after loading with the JavaScript JIT off: it's on from Margin's next start on this macOS")
    }
}

// Every Margin window's page in one web content process (DECISIONS.md "One page process for Margin's windows"). WebKit
// gives each web view a process of its own; each held about 85 MB for Margin's page, about 60 MB of it the page's
// code, theme and data, which a window more brought again (measured 2026-11-29: 4 windows, about 395 MB with a process
// each, about 310 MB in one). A web view made with another's `_relatedWebView` (a private switch on
// WKWebViewConfiguration, docs/PRIVATE-APIS.md: what WebKit does for a page's `window.open`) goes in that one's
// process. Its own page, its own state, its own bridge and appearance; only the process is shared (Margin's own page,
// one origin, no theme script). If that process stops, every window's page loads again (each its own
// `webViewWebContentProcessDidTerminate`), all in one new process (measured). Each step is checked, and anything
// missing or different makes a web view with a process of its own, as before: never an exception (WebKit throws for a
// related view of another data store or process pool, so both are checked to be the same).
// Margin's own pages without WebKit's JavaScript JIT (decision 2026-12-09, Settings › Tabs "Use less memory", on unless
// turned off). Measured off screen (2026-12-08): the page started at 99 MB instead of 113 and peaked at 121-159 MB
// instead of 214-290 between collections, about half in use (~170 MB against 300-440); its scripts ran about twice as
// long (a theme drawn in ~140 ms instead of ~60, a key in the palette ~11 ms instead of ~5.5). The switch is a process
// pool made with a private `_WKProcessPoolConfiguration` whose JIT is off (docs/PRIVATE-APIS.md), set on the
// configuration every window's web view is made from (one pool: the windows still share one process). Each step is
// checked; anything missing leaves WebKit's default, the JIT on ("unavailable"). And if the pages stop soon after
// loading with it off, twice in a run, Margin starts with it on on that macOS from then on (OverlayPages
// `pageStopped`), until macOS is updated.
enum OverlayJIT {
    enum Want: Equatable { case on, off, failed }
    static let setting = "saveMemory" // (Margin's settings: on unless false)
    static let stateKey = "pageJIT" // (laid over the settings drawn, never kept: OverlayPages `jit`)
    static let failedKey = "MarginPagesJITOffFailed" // (the app's defaults: the macOS it failed on)
    static let soonAfter = 30.0 // a stop this soon after its page started loading counts
    static let sameStop = 2.0 // ...once for every window whose page went with it
    static let failsAfter = 2
    nonisolated static var build: String { ProcessInfo.processInfo.operatingSystemVersionString }

    /// This start's choice: the person's setting (off unless turned on again), on where it failed on this macOS.
    static func want(_ settings: JSONObject, failedOn: String?, build: String) -> Want {
        guard settings[setting] as? Bool != false else { return .on }
        return failedOn == build ? .failed : .off
    }

    /// The JIT turned off for every web view made from `configuration`: "off", or "on (why)", WebKit's default kept.
    @MainActor static func off(_ configuration: WKWebViewConfiguration) -> String {
        let initSel = NSSelectorFromString("_initWithConfiguration:"), allocSel = NSSelectorFromString("alloc")
        // (The pool's class by name: its own name is deprecated, a warning the app's build refuses.)
        guard !PublicOnly.on, let poolClass = NSClassFromString("WKProcessPool"), let cfgClass = NSClassFromString("_WKProcessPoolConfiguration") as? NSObject.Type,
              cfgClass.instancesRespond(to: NSSelectorFromString("setJITEnabled:")), cfgClass.instancesRespond(to: NSSelectorFromString("isJITEnabled")),
              let initMethod = class_getInstanceMethod(poolClass, initSel),
              method_getTypeEncoding(initMethod).map({ String(cString: $0) }) == "@24@0:8@16",
              let meta = object_getClass(poolClass) else { return "on (WebKit has no JIT switch here)" }
        let cfg = cfgClass.init()
        cfg.setValue(false, forKey: "JITEnabled")
        guard cfg.value(forKey: "JITEnabled") as? Bool == false else { return "on (the switch didn't turn off)" }
        typealias Alloc = @convention(c) (AnyClass, Selector) -> Unmanaged<AnyObject>
        typealias Init = @convention(c) (AnyObject, Selector, AnyObject) -> Unmanaged<AnyObject>
        // (alloc's object is taken by init, which hands back its own: one retain, the pool's.)
        let raw = unsafeBitCast(class_getMethodImplementation(meta, allocSel), to: Alloc.self)(poolClass, allocSel)
        let pool = unsafeBitCast(method_getImplementation(initMethod), to: Init.self)(raw.takeUnretainedValue(), initSel, cfg).takeRetainedValue()
        guard pool.isKind(of: poolClass) else { return "on (the pool wasn't made)" }
        configuration.setValue(pool, forKey: "processPool")
        return "off"
    }
}

enum OverlaySharedProcess {
    static let setter = "_setRelatedWebView:"
    nonisolated static var allowed: Bool { UserDefaults.standard.object(forKey: "MarginSharedPageProcess") as? Bool ?? true }

    /// A copy of `base` whose web view goes in `related`'s process, or nil and why not (said: "own process: …").
    @MainActor static func configuration(_ base: WKWebViewConfiguration, relatedTo related: WKWebView?) -> (WKWebViewConfiguration?, String) {
        guard !PublicOnly.on else { return (nil, "own process: public calls only") }
        guard let related else { return (nil, "the first page: a process of its own") }
        let sel = NSSelectorFromString(setter)
        // (An object argument: `v24@0:8@16`.)
        guard let method = class_getInstanceMethod(WKWebViewConfiguration.self, sel),
              method_getTypeEncoding(method).map({ String(cString: $0) }) == "v24@0:8@16" else {
            return (nil, "own process: WebKit has no \(setter) here")
        }
        guard let copy = base.copy() as? WKWebViewConfiguration else { return (nil, "own process: the configuration didn't copy") }
        let theirs = related.configuration
        // (The pool read by its key: its property is deprecated, though WebKit still checks it for a related view.)
        guard theirs.websiteDataStore === copy.websiteDataStore,
              (theirs.value(forKey: "processPool") as AnyObject?) === (copy.value(forKey: "processPool") as AnyObject?) else {
            return (nil, "own process: the related page's data store or process pool isn't this one's")
        }
        typealias Set = @convention(c) (AnyObject, Selector, AnyObject) -> Void
        unsafeBitCast(method_getImplementation(method), to: Set.self)(copy, sel, related)
        return (copy, "shared: one process for Margin's windows")
    }

    // Logged when it changes, not for every window.
    @MainActor private static var said = ""
    @MainActor static func note(_ now: String) {
        guard now != said, !now.hasPrefix("the first page") else { return }
        said = now
        Diagnostics.note("Margin's windows' page process: \(now)")
    }
}

// The overlay's frame rate (issue #14). WebKit draws a web view an app embeds near 60 times a second, even on a
// 120 Hz display (its PreferPageRenderingUpdatesNear60FPSEnabled, on by default and with no public switch), so the
// overlay's motion can look less smooth than the native animations around it. `uncap` turns that feature off
// through WKPreferences' private feature list (docs/PRIVATE-APIS.md); each step is checked, and anything missing
// leaves the cap as it is. `probe` is a page script that logs the gaps between the overlay's frames for 1.5 s
// after each press, wheel, key or animation: 8.3 ms is 120 Hz, 16.7 ms is 60. Each frame over 2.5 frames long is listed
// with when it ended (+ms since the first frame, and @ the clock's ms mod 100 000, to set beside the app's own log) and
// how long Margin's own script ran in it (`marginApp.stats()`): a long frame with none of it was made long elsewhere.
enum OverlayFrameRate {
    static let feature = "PreferPageRenderingUpdatesNear60FPSEnabled"

    /// What happened, for the log: the display's rate, or why the cap stays.
    @MainActor static func uncap(_ preferences: WKPreferences) -> String {
        let cls: AnyClass = WKPreferences.self
        let list = NSSelectorFromString("_features")
        let set = NSSelectorFromString("_setEnabled:forFeature:")
        let get = NSSelectorFromString("_isEnabledForFeature:")
        guard !PublicOnly.on, (cls as AnyObject).responds(to: list), preferences.responds(to: set), preferences.responds(to: get),
              let setter = class_getInstanceMethod(cls, set), let getter = class_getInstanceMethod(cls, get),
              let features = (cls as AnyObject).perform(list)?.takeUnretainedValue() as? [NSObject] else {
            return "kept near 60 fps: WebKit's feature list isn't there"
        }
        let keyed = NSSelectorFromString("key")
        guard let target = features.first(where: { $0.responds(to: keyed) && ($0.value(forKey: "key") as? String) == feature }) else {
            return "kept near 60 fps: WebKit has no \(feature)"
        }
        typealias Set = @convention(c) (AnyObject, Selector, Bool, AnyObject) -> Void
        typealias Get = @convention(c) (AnyObject, Selector, AnyObject) -> Bool
        unsafeBitCast(method_getImplementation(setter), to: Set.self)(preferences, set, false, target)
        let still = unsafeBitCast(method_getImplementation(getter), to: Get.self)(preferences, get, target)
        return still ? "kept near 60 fps: \(feature) didn't turn off" : "the display's rate (\(feature) off)"
    }

    static let probe = #"""
    (() => {
      const post = (text) => { try { window.webkit.messageHandlers.margin.postMessage({ op: 'log', level: 'note', text }); } catch {} };
      let busy = false;
      const sample = (why) => {
        if (busy) return;
        busy = true;
        const gaps = [];
        // (Margin's own work in the page between frames, from its counts (overlay.ts `stats`): measuring the page
        // slot and what's over it, and handling the app's word. Beside each long frame: whether the page's own
        // script made it long, or something outside it did.)
        const ours = () => { try { const s = window.marginApp?.stats?.(); return s ? s.hitsMs + s.measureMs + s.receivedMs : 0; } catch { return 0; } };
        const work = [];
        requestAnimationFrame((first) => {
          let last = first;
          let was = ours();
          const end = first + 1500;
          const tick = (t) => {
            const now = ours();
            gaps.push(t - last);
            work.push([t - first, now - was]);
            last = t;
            was = now;
            if (t < end) { requestAnimationFrame(tick); return; }
            busy = false;
            const sorted = [...gaps].sort((a, b) => a - b);
            const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
            const median = at(0.5);
            const long = gaps.map((g, i) => [g, work[i]]).filter(([g]) => g > median * 2.5);
            const script = work.reduce((n, [, ms]) => n + ms, 0);
            const which = long.slice(0, 10).map(([g, [at, ms]]) => `${Math.round(g)} at +${Math.round(at)} (ours ${ms.toFixed(1)}) @${Math.round(performance.timeOrigin + first + at) % 100000}`).join(', ');
            post(`frame probe (${why}): ${gaps.length} frames, median ${median.toFixed(1)} ms (${Math.round(1000 / median)} fps), 95th ${at(0.95).toFixed(1)} ms, longest ${sorted[sorted.length - 1].toFixed(1)} ms, ${long.length} longer than 2.5 frames${long.length ? `: ${which}` : ''}; Margin's script ${script.toFixed(1)} ms in all`);
          };
          requestAnimationFrame(tick);
        });
      };
      for (const type of ['pointerdown', 'wheel', 'keydown']) addEventListener(type, () => sample(type), { capture: true, passive: true });
      for (const type of ['transitionstart', 'animationstart']) document.addEventListener(type, () => sample(type.replace('start', '')), true);
    })();
    """#
}

// The system's own materials in Margin's page (Liquid Glass's: `-apple-visual-effect` in its CSS, theme.json
// `systemMaterials`; Edit Theme Color's glass). WebKit only knows that property in a web view with "system
// appearance" on, a private switch (docs/PRIVATE-APIS.md): `-[WKWebView _setUseSystemAppearance:]`, per view and
// live. It's on only while the page asks for it (the theme drawn says `systemMaterials`, or Edit Theme Color's panel
// is open: its glass, M2.9 step 5), since it changes more than the property: links take AppKit's colours, and in Dark
// Mode `color-scheme: light` is no longer honoured (a light-only theme's own controls, scroll bars and `light-dark()`
// would turn dark: an imported theme's Settings; DECISIONS.md "Liquid Glass", "M2.9 step 5 spike"). The page asks before it
// makes a style sheet that uses them (app/shared/host/materials.ts, the `appearance` message). Each step is checked,
// and anything missing leaves the switch off: the theme then draws its plain fills and the picker its solid panel
// (`@supports (-apple-visual-effect: …)` is false). `defaults write com.unibox.margin MarginSystemAppearance -bool NO`
// keeps it off for everything.
enum OverlaySystemAppearance {
    static let setter = "_setUseSystemAppearance:"
    static let getter = "_useSystemAppearance"
    nonisolated static var allowed: Bool { UserDefaults.standard.object(forKey: "MarginSystemAppearance") as? Bool ?? true }

    /// Turns a web view's system appearance on or off. What happened, for the log: "on", "off", or "off: why".
    @MainActor static func set(_ on: Bool, for webView: WKWebView, allowed: Bool = allowed) -> String {
        let cls: AnyClass = WKWebView.self
        let set = NSSelectorFromString(setter)
        let get = NSSelectorFromString(getter)
        // (A BOOL is `B` on Apple silicon, `c` on Intel.)
        guard !PublicOnly.on, webView.responds(to: set), webView.responds(to: get),
              let setMethod = class_getInstanceMethod(cls, set), let getMethod = class_getInstanceMethod(cls, get),
              let setTypes = method_getTypeEncoding(setMethod).map({ String(cString: $0) }),
              let getTypes = method_getTypeEncoding(getMethod).map({ String(cString: $0) }),
              ["v20@0:8B16", "v20@0:8c16"].contains(setTypes), ["B16@0:8", "c16@0:8"].contains(getTypes) else {
            return "off: WebKit has no system appearance switch here"
        }
        typealias Set = @convention(c) (AnyObject, Selector, Bool) -> Void
        typealias Get = @convention(c) (AnyObject, Selector) -> Bool
        let read = { unsafeBitCast(method_getImplementation(getMethod), to: Get.self)(webView, get) }
        let want = on && allowed
        if read() != want { unsafeBitCast(method_getImplementation(setMethod), to: Set.self)(webView, set, want) }
        guard read() == want else { return "off: WebKit's system appearance didn't turn \(want ? "on" : "off")" }
        return want ? "on" : on ? "off: MarginSystemAppearance is NO" : "off"
    }

    // Logged when it changes, not for every theme drawn.
    @MainActor private static var said = "off"
    @MainActor static func note(_ now: String) {
        guard now != said else { return }
        said = now
        Diagnostics.note("overlay system appearance (system materials: a theme's, or Edit Theme Color's glass): \(now)")
    }
}
