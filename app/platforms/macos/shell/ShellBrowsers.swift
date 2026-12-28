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
    // what their files and Margin's links say.
    func browserSetup() -> JSONObject {
        var list: [JSONObject] = [["id": "safari", "name": "Safari", "short": "Safari", "installed": true]]
        if let sites = UserDefaults.standard.object(forKey: Self.allSitesKey) as? Bool { list[0]["sites"] = sites }
        let root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
        func add(_ id: String, _ name: String, _ short: String, _ bundle: String, _ read: (URL) -> ChromiumSetup.Files) {
            let installed = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle) != nil
            let running = !NSRunningApplication.runningApplications(withBundleIdentifier: bundle).isEmpty
            // (Open outside Margin: running, and not the instance Margin started.)
            let ours = host?.launchedPid(bundleId: bundle) != nil
            let linked = links.values.contains { $0.connection.isUp && $0.connection.hello.browser == id }
            list.append(ChromiumSetup.facts(id: id, name: name, short: short, installed: installed, running: running, outside: running && !ours, linked: linked, files: installed ? root.map(read) : nil))
        }
        for b in ChromiumBrowser.all { add(b.id, b.name, b.short, b.bundle) { ChromiumSetup.read(b, root: $0, connector: Connector.url) } }
        add(GeckoSetup.id, GeckoSetup.name, GeckoSetup.name, GeckoSetup.bundle) { GeckoSetup.read(root: $0, connector: Connector.url) }
        if list[list.count - 1]["installed"] as? Bool == true { list[list.count - 1]["fromFile"] = true }
        return ["chosen": DefaultBrowser.chosen, "browsers": list, "access": SafariAX.trusted ? "on" : SystemSettings.access.rawValue]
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
        UserDefaults.standard.set(id, forKey: DefaultBrowser.key)
        var moved = 0
        for (spaceId, value) in library.spaces() where (value["browser"] as? String ?? "safari") != id {
            if library.perform("setSpaceProfile", ["spaceId": spaceId, "browser": id]).ok { moved += 1 }
        }
        Diagnostics.note("browser: \(id) chosen; \(moved) space(s) open new tabs in it")
        return true
    }

    // A Settings › Browser button: Margin.app registered with the browser again (its host files), the browser's Extensions
    // page opened (in the browser, as the person would: it runs outside Margin then), or a browser open outside Margin
    // asked to quit (as its own Quit would; a question it asks is the person's; the `browser-outside` notice's button too).
    // The rows are read again after.
    func browserFix(_ browser: String, _ action: String) {
        if action == "access" { return SystemSettings.access.open() }
        if action == "desktop" { return SystemSettings.desktop.open() }
        if browser == "safari", action == "extensions" { return SFSafariApplication.showPreferencesForExtension(withIdentifier: marginExtensionIdentifier) { _ in } }
        guard let (short, bundle, extensions) = ChromiumBrowser.named(browser).map({ ($0.short, $0.bundle, $0.extensionsPage) })
            ?? (browser == GeckoSetup.id ? (GeckoSetup.name, GeckoSetup.bundle, GeckoSetup.addonsPage) : nil) else { return }
        switch action {
        case "register":
            Connector.installHostFiles()
        case "extensions":
            guard let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle), let page = URL(string: extensions) else { return }
            NSWorkspace.shared.open([page], withApplicationAt: app, configuration: NSWorkspace.OpenConfiguration())
        case "quit":
            // (Only an instance Margin didn't start: Margin's own is quit with Margin, or as its last window closes.)
            let ours = host?.launchedPid(bundleId: bundle)
            let theirs = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).filter { $0.processIdentifier != ours }
            for app in theirs { app.terminate() }
            quitting(theirs, short) { [weak self] in _ = self?.hosted?.uiRequest("outside.gone", ["browser": browser]) }
        default:
            return
        }
        Diagnostics.note("browser: \(short): \(action) asked")
        for delay in [1.0, 3.0] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.hostedSettings?.readBrowserSetup() }
        }
    }

    // `gone` once every one of `apps`, asked to quit, has: a window whose card said its page's browser is open outside
    // Margin shows that page then (margin-core session/outside.rs `outside_gone`). Looked at for a minute (it may ask the
    // person something first); after that the card's own button does it.
    private func quitting(_ apps: [NSRunningApplication], _ name: String, looks: Int = 240, gone: @escaping () -> Void) {
        guard apps.contains(where: { !$0.isTerminated }) else {
            Diagnostics.note("browser: \(name): has quit")
            return gone()
        }
        guard looks > 0 else { return Diagnostics.note("browser: \(name): still open a minute after it was asked to quit") }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in self?.quitting(apps, name, looks: looks - 1, gone: gone) }
    }
}
