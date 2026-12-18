// Settings › Browser on the Mac (decisions/2026-12-18-browser-settings.md): the browser web pages open in (Safari,
// Chrome or Edge: `MarginDefaultBrowser`, every space's new tabs), what each needs to work in Margin as read now
// (Chrome's and Edge's: app/engines/chromium/mac/ChromiumSetup.swift), and the fixes its buttons ask for. The form and its
// words are the page's (app/shared/ui/settings-form.ts `BROWSER_NEEDS`); this reads and does.

import AppKit

extension DefaultBrowser {
    // The browser chosen now (its name: `safari`, `chrome`, `edge`), as the setting resolves, never said in the log.
    static var chosen: String {
        let v = UserDefaults.standard.string(forKey: key)
        return SessionRules.call(["rule": "defaultBrowser", "setting": v ?? NSNull()])["name"] as? String ?? "safari"
    }
}

extension Shell {
    // Every browser Margin hosts, as Settings › Browser takes them (`browserSetup`): Safari, then Chrome and Edge with
    // what their files and Margin's links say.
    func browserSetup() -> JSONObject {
        var list: [JSONObject] = [["id": "safari", "name": "Safari", "short": "Safari", "installed": true]]
        let root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
        for b in ChromiumBrowser.all {
            let installed = NSWorkspace.shared.urlForApplication(withBundleIdentifier: b.bundle) != nil
            let running = !NSRunningApplication.runningApplications(withBundleIdentifier: b.bundle).isEmpty
            // (Open outside Margin: running, and not the instance Margin started.)
            let ours = host?.launchedPid(bundleId: b.bundle) != nil
            let linked = links.values.contains { $0.connection.isUp && $0.connection.hello.browser == b.id }
            let files = installed ? root.map { ChromiumSetup.read(b, root: $0, connector: Connector.url) } : nil
            list.append(ChromiumSetup.facts(b, installed: installed, running: running, outside: running && !ours, linked: linked, files: files))
        }
        return ["chosen": DefaultBrowser.chosen, "browsers": list]
    }

    // The browser chosen in Settings › Browser: kept, and every space whose new tabs open in another browser moved to it
    // (its profile its browser's own: none named, the first copy linked: margin-core `any_browser_profile`). Tabs the
    // person has keep theirs. False: not one Margin hosts, or not installed.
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
            if library.perform("setSpaceProfile", ["spaceId": spaceId, "profile": NSNull(), "browser": id]).ok { moved += 1 }
        }
        Diagnostics.note("browser: \(id) chosen; \(moved) space(s) open new tabs in it")
        return true
    }

    // A Settings › Browser button: Margin.app registered with the browser again (its host files), the browser's Extensions
    // page opened (in the browser, as the person would: it runs outside Margin then), or a browser open outside Margin
    // asked to quit (as its own Quit would; a question it asks is the person's). The rows are read again after.
    func browserFix(_ browser: String, _ action: String) {
        guard let b = ChromiumBrowser.named(browser) else { return }
        switch action {
        case "register":
            Connector.installHostFiles()
        case "extensions":
            guard let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: b.bundle), let page = URL(string: b.extensionsPage) else { return }
            NSWorkspace.shared.open([page], withApplicationAt: app, configuration: NSWorkspace.OpenConfiguration())
        case "quit":
            // (Only an instance Margin didn't start: Margin's own is quit with Margin, or as its last window closes.)
            let ours = host?.launchedPid(bundleId: b.bundle)
            for app in NSRunningApplication.runningApplications(withBundleIdentifier: b.bundle) where app.processIdentifier != ours {
                app.terminate()
            }
        default:
            return
        }
        Diagnostics.note("browser: \(b.short): \(action) asked from Settings")
        for delay in [1.0, 3.0] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.hostedSettings?.readBrowserSetup() }
        }
    }
}
