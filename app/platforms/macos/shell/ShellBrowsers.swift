// Settings › Browser on the Mac (decisions/2026-12-18-browser-settings.md): the browser web pages open in (Safari,
// Chrome, Edge or Firefox: `MarginDefaultBrowser`, every space's new tabs), what each needs to work in Margin as read now
// (app/engines/chromium/mac/ChromiumSetup.swift, app/engines/gecko/mac/GeckoSetup.swift), and the fixes its buttons ask for. The form and its
// words are the page's (app/shared/ui/settings-form.ts `BROWSER_NEEDS`); this reads and does.

import AppKit
import SafariServices

extension DefaultBrowser {
    // The browser chosen now (its name: `safari`, `chrome`, `edge`, `firefox`), as the setting resolves, never said in the log.
    static var chosen: String {
        let v = UserDefaults.standard.string(forKey: key)
        return SessionRules.call(["rule": "defaultBrowser", "setting": v ?? NSNull()])["name"] as? String ?? "safari"
    }
}

nonisolated enum PageBrowsers {
    /// What does the page toolbar's buttons for a page of that browser's. Nil: Safari (SafariChrome.swift).
    static func tools(_ browser: String) -> PageBrowserTools? {
        ChromiumBrowser.named(browser).map { ChromiumTools(browser: $0) } ?? (browser == GeckoSetup.id ? GeckoTools() : nil)
    }
}

extension Shell {
    // Every browser Margin hosts, as Settings › Browser takes them (`browserSetup`): Safari, then Chrome, Edge and Firefox with
    // what the extension has said over its link.
    func browserSetup() -> JSONObject {
        // (Safari: its extension as macOS last said it, asked again each time: told once it's known.)
        let theirs = host?.safariRun().map { !$0.hosting && !$0.hosted } == true
        var safari: JSONObject = ["id": "safari", "name": "Safari", "short": "Safari", "installed": true,
                                  "running": NSRunningApplication.runningApplications(withBundleIdentifier: safariIdentifier).isEmpty == false,
                                  "outside": theirs, "linked": links.values.contains { $0.connection.isUp && $0.connection.hello.browser == "safari" }]
        safari["extension"] = (safariExtensionOn ?? everLinked("safari")) ? "on" : "off"
        safari["sites"] = UserDefaults.standard.bool(forKey: Self.allSitesKey)
        CardFixes.safariExtension { [weak self] on in
            guard let self, self.safariExtensionOn != on else { return }
            self.safariExtensionOn = on
            self.hostedSettings?.readBrowserSetup()
        }
        var list: [JSONObject] = [safari]
        func add(_ id: String, _ name: String, _ short: String, _ bundle: String) {
            let installed = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle) != nil
            let running = !NSRunningApplication.runningApplications(withBundleIdentifier: bundle).isEmpty
            // (Open outside Margin: running, and not the instance Margin started.)
            let ours = host?.launchedPid(bundleId: bundle) != nil
            let linked = links.values.contains { $0.connection.isUp && $0.connection.hello.browser == id }
            list.append(ChromiumSetup.facts(id: id, name: name, short: short, installed: installed, running: running, outside: running && !ours, linked: linked, files: installed ? .init(hostFile: "ok", extensionState: everLinked(id) ? "on" : "missing", profilesOn: linkedProfiles(id).count) : nil))
        }
        for b in ChromiumBrowser.all { add(b.id, b.name, b.short, b.bundle) }
        add(GeckoSetup.id, GeckoSetup.name, GeckoSetup.name, GeckoSetup.bundle)
        if list[list.count - 1]["installed"] as? Bool == true { list[list.count - 1]["fromFile"] = true }
        return ["chosen": DefaultBrowser.chosen, "browsers": list, "access": SafariAX.accessState,
                "accessName": SystemSettings.accessName, "older": ProcessInfo.processInfo.operatingSystemVersion.majorVersion < 27]
    }

    // Whether Margin in Safari may run on every website: only it can see that, and it says so as it changes
    // (onboarding.ts `reportAccess`, by the extension handler's notification).
    static let allSitesKey = "setup.allSites"
    func hearsSafariSetup() {
        DistributedNotificationCenter.default().addObserver(forName: Notification.Name("com.unibox.margin.setup"), object: nil, queue: .main) { [weak self] note in
            guard let text = note.object as? String, let said = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? JSONObject,
                  said["type"] as? String == "status", let all = said["allSites"] as? Bool else { return }
            UserDefaults.standard.set(all, forKey: Shell.allSitesKey)
            MainActor.assumeIsolated { self?.hostedSettings?.readBrowserSetup() }
        }
    }

    // The browser chosen in Settings › Browser: kept, and every space whose new tabs open in another browser moved to it
    // (its profile the one it had in that browser before, else the first copy linked: margin-core `with_space_profile`,
    // `browser_copy`). Tabs the person has keep theirs. False: not one Margin hosts, or not installed.
    @discardableResult func chooseBrowser(_ id: String) -> Bool {
        let out = SessionRules.call(["rule": "defaultBrowser", "setting": id])
        guard out["supported"] as? Bool == true, out["name"] as? String == id,
              let bundle = out["bundleId"] as? String, NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle) != nil else {
            Diagnostics.note("browser: \(id.prefix(20)) not chosen: not one Margin hosts here, or not installed")
            return false
        }
        if !trial { UserDefaults.standard.set(id, forKey: DefaultBrowser.key) }
        var moved = 0
        for (spaceId, value) in library.spaces() where (value["browser"] as? String ?? "safari") != id {
            if library.perform("setSpaceProfile", ["spaceId": spaceId, "browser": id]).ok { moved += 1 }
        }
        Diagnostics.note("browser: \(id) chosen; \(moved) space(s) open new tabs in it")
        return true
    }

    // A Settings › Browser button, or a page card's: Margin.app registered with the browser again (its host files), the browser's
    // Extensions page opened (in the browser, as the person would: it runs outside Margin then), a browser open outside Margin
    // asked to quit (as its own Quit would; a question it asks is the person's), or that one shown to them, so they can answer
    // it. The rows are read again after.
    func browserFix(_ browser: String, _ action: String) {
        // (What it needs of macOS itself: `margin`.)
        if action == "access" {
            guard !options.harness, !PrivateCalls.inTests else { return }
            library.bring("mark", ["action": "access"])
            SafariAX.deferCheck(false)
            SafariAX.askOnce()
            SystemSettings.access.open()
            stepCard.show { [weak self] in self?.hostedSettings?.readBrowserSetup() }
            return
        }
        if action == "desktop" { return SystemSettings.desktop.open() }
        guard let b = Browsers.named(browser), case let bundle = browser == GeckoSetup.id ? GeckoSetup.bundle : b.bundle else { return }
        // (Only an instance Margin didn't start: Margin's own is quit with Margin, or as its last window closes.)
        let ours = host?.launchedPid(bundleId: bundle)
        let theirs = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).filter { $0.processIdentifier != ours }
        switch action {
        case "get":
            guard !options.harness, let address = library.bring("download", ["browser": browser])["url"] as? String,
                  let url = URL(string: address),
                  let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: safariIdentifier) else { return }
            NSWorkspace.shared.open([url], withApplicationAt: app, configuration: NSWorkspace.OpenConfiguration())
        case "register":
            Connector.installHostFiles()
        case "extensions":
            if b.tabbed { cardFixes?.fix("off"); break }
            guard let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle), let page = b.extensions.flatMap(URL.init(string:)) else { return }
            NSWorkspace.shared.open([page], withApplicationAt: app, configuration: NSWorkspace.OpenConfiguration())
        case "quit":
            for app in theirs { app.terminate() }
            stage(browser, theirs.isEmpty ? nil : "quitting")
            if theirs.isEmpty { browserGone(browser) }
            DispatchQueue.main.asyncAfter(deadline: .now() + Self.quitAsks) { [weak self] in
                if theirs.contains(where: { !$0.isTerminated }) { self?.stage(browser, "asking") }
            }
        case "show":
            theirs.first?.activate()
            stage(browser, nil) // (its question answered or not: the card says where it is again)
        default:
            return
        }
        Diagnostics.note("browser: \(b.name): \(action) asked")
        for delay in [1.0, 3.0] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.hostedSettings?.readBrowserSetup() }
        }
    }
    // A private window in a browser that's open outside Margin, the person's own: there, by its own menu, and it in front.
    func privateOutside(_ browser: String) async -> PrivateMenu {
        guard let b = Browsers.named(browser), let key = b.privateKey else { return .unread }
        let ours = host.map { h in b.bundles.compactMap { h.launchedPid(bundleId: $0) } } ?? []
        guard let app = b.bundles.lazy.flatMap({ NSRunningApplication.runningApplications(withBundleIdentifier: $0) }).first(where: { !ours.contains($0.processIdentifier) }) else { return .unread }
        let said = await PrivateDoorAX().menu(app.processIdentifier, key: key, press: true)
        if said == .ready { app.activate() }
        return said
    }
    // A browser asked to quit that's still there after this long may be asking the person something.
    private static let quitAsks = 5.0
    private func stage(_ browser: String, _ why: String?) { _ = hosted?.uiRequest("outside.quitting", ["browser": browser, "why": why ?? NSNull()]) }
    private func browserGone(_ browser: String) { _ = hosted?.uiRequest("outside.gone", ["browser": browser]) }

    // A browser that quit, asked by Margin or by the person: a window whose card said its page's browser is open outside
    // Margin shows that page then (margin-core session/outside.rs `outside_gone`).
    func watchBrowsersQuit() {
        guard browserQuits == nil else { return }
        browserQuits = NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didTerminateApplicationNotification, object: nil, queue: .main) { [weak self] note in
            let bundle = (note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication)?.bundleIdentifier
            MainActor.assumeIsolated {
                guard let self, let bundle, let b = Browsers.all.first(where: { $0.bundles.contains(bundle) }) else { return }
                guard NSRunningApplication.runningApplications(withBundleIdentifier: bundle).allSatisfy(\.isTerminated) else { return }
                self.browserGone(b.id)
            }
        }
    }
}
