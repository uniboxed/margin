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
    var pageChoice: JSONObject { library.liveValues("imports")["webPages"] as? JSONObject ?? [:] }

    // Every browser Margin hosts, as Settings › Browser takes them (`browserSetup`): Safari, then Chrome, Edge and Firefox with
    // what the extension has said over its link.
    func browserSetup() -> JSONObject {
        // (Safari: its extension as macOS last said it, asked again each time: told once it's known.)
        let theirs = host?.safariRun().map { !$0.hosting && !$0.hosted } == true
        var safari: JSONObject = ["id": "safari", "name": "Safari", "short": "Safari", "installed": true,
                                  "running": NSRunningApplication.runningApplications(withBundleIdentifier: safariIdentifier).isEmpty == false,
                                  "outside": theirs, "linked": links.values.contains { $0.connection.isUp && $0.connection.hello.browser == "safari" }]
        // (A copy of its linked now is on, whatever macOS last said.)
        safari["extension"] = safari["linked"] as? Bool == true || (safariExtensionOn ?? everLinked("safari")) ? "on" : "off"
        safari["sites"] = Self.allSites(UserDefaults.standard.dictionary(forKey: Self.allSitesKey) as? [String: Bool] ?? [:], in: pageChoice["profile"] as? String)
        if !options.harness && !PrivateCalls.inTests && !trial { for wish in SafariSetup.Wish.allCases { safari[wish.rawValue] = SafariSetup.has(wish) } }
        CardFixes.safariExtension { [weak self] on in
            guard let self, self.safariExtensionOn != on else { return }
            self.safariExtensionOn = on
            self.hostedSettings?.readBrowserSetup()
        }
        let root = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support")
        var list: [JSONObject] = [safari]
        func add(_ id: String, _ name: String, _ short: String, _ bundle: String) {
            let installed = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle) != nil
            let running = !NSRunningApplication.runningApplications(withBundleIdentifier: bundle).isEmpty
            // (Open outside Margin: running, and not the instance Margin started.)
            let ours = host?.launchedPid(bundleId: bundle) != nil
            let linked = links.values.contains { $0.connection.isUp && $0.connection.hello.browser == id }
            let hostFile = !installed || trial ? "ok" : ChromiumBrowser.named(id).map {
                ChromiumSetup.hostFile(data: root.appendingPathComponent($0.hosts), connector: Connector.url)
            } ?? GeckoSetup.hostFile(root: root, connector: Connector.url)
            list.append(ChromiumSetup.facts(id: id, name: name, short: short, installed: installed, running: running, outside: running && !ours, linked: linked, files: installed ? .init(hostFile: hostFile, extensionState: everLinked(id) ? "on" : "missing", profilesOn: linkedProfiles(id).count) : nil))
        }
        for b in ChromiumBrowser.all { add(b.id, b.name, b.short, b.bundle) }
        add(GeckoSetup.id, GeckoSetup.name, GeckoSetup.name, GeckoSetup.bundle)
        if list[list.count - 1]["installed"] as? Bool == true { list[list.count - 1]["fromFile"] = true }
        let choice = pageChoice
        var chosen = choice["browser"] as? String ?? DefaultBrowser.chosen
        for i in list.indices {
            guard let id = list[i]["id"] as? String else { continue }
            var row = list[i]
            row["tabbed"] = Browsers.named(id)?.tabbed
            if !options.harness && !PrivateCalls.inTests && !trial {
                if let b = Browsers.named(id), let corner = b.developerMode {
                    row["corner"] = corner
                    row["press"] = b.store
                    row["way"] = browserWay(b)
                } else if row["fromFile"] as? Bool == true {
                    row["way"] = ExtensionFolder.signedFile == nil ? "absent" : "file"
                }
            }
            let profiles = profilesOf(id)
            row["names"] = profiles.profiles.map { ["id": $0, "name": profiles.name($0)] }
            row["stage"] = browserStages[id]
            row["begun"] = browserSetupBegun.contains(id)
            row["privateAccess"] = privateAccess[id] // (not known: left out)
            row["rule"] = "browserState"
            row.merge(SessionRules.call(row)) { _, value in value }
            row["rule"] = nil
            if row["installed"] as? Bool == true {
                if browserIcons[id] == nil, let b = Browsers.named(id),
                   let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id == GeckoSetup.id ? GeckoSetup.bundle : b.bundle),
                   let icon = AppCatalog.renderIcon(path: app.path, pixels: 40) {
                    browserIcons[id] = "data:image/png;base64," + icon.base64EncodedString()
                }
                row["icon"] = browserIcons[id]
            }
            list[i] = row
            if browserWaiting == id && row["state"] as? String == "ready" {
                browserWaiting = nil
                if setPageBrowser(id, profile: nil) { chosen = id }
            }
        }
        var setup: JSONObject = ["chosen": chosen, "browsers": list, "access": SafariAX.accessState,
            "accessName": SystemSettings.accessName, "older": ProcessInfo.processInfo.operatingSystemVersion.majorVersion < 27]
        setup["itemWindows"] = SessionRules.constants["itemWindows"]
        setup["chosenProfile"] = pageChoice["profile"]
        setup["waitsFor"] = browserWaiting
        if browserMove?["browser"] as? String == chosen { setup["move"] = browserMove }
        return setup
    }

    // How Margin gets into Chrome, Edge or Brave: from the Chrome Web Store once the feed says it has one that works, else from the
    // folder (margin-core session/browser_setup.rs `way`).
    func browserWay(_ b: Browser) -> String {
        var facts: JSONObject = ["rule": "browserWay", "folder": ExtensionFolder.current != nil, "linked": everLinked(b.id), "open": browserFolders.contains(b.id),
                                 "store": b.store != nil && ownUpdates?.updates.store == true]
        facts["from"] = UserDefaults.standard.string(forKey: "setup.from." + b.id)
        return SessionRules.call(facts)["way"] as? String ?? "folder"
    }

    // Whether Margin in Safari may run on every website, by profile: each profile's copy can see only its own, and says so as
    // it changes (onboarding.ts `reportAccess`, by the extension handler's notification).
    static let allSitesKey = "setup.sites"
    func hearsSafariSetup() {
        DistributedNotificationCenter.default().addObserver(forName: Notification.Name("com.unibox.margin.setup"), object: nil, queue: .main) { [weak self] note in
            guard let text = note.object as? String, let said = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? JSONObject,
                  let type = said["type"] as? String else { return }
            if type == "event", let name = said["name"] as? String, SafariSetup.seenPages.contains(name), !UserDefaults.standard.bool(forKey: SafariSetup.Wish.newTabs.key) {
                SafariSetup.note(.newTabs)
                MainActor.assumeIsolated { self?.hostedSettings?.readBrowserSetup() }
            }
            guard type == "status", let all = said["allSites"] as? Bool else { return }
            let profile = said["profile"] as? String ?? SafariProfiles.defaultMargin
            guard profile.count <= 64 else { return }
            var by = UserDefaults.standard.dictionary(forKey: Shell.allSitesKey) as? [String: Bool] ?? [:]
            guard by[profile] != all else { return }
            by[profile] = all
            UserDefaults.standard.set(by, forKey: Shell.allSitesKey)
            Diagnostics.note("browser: Safari: Margin \(all ? "allowed" : "not allowed") on every website in \(profile == SafariProfiles.defaultMargin ? "its first profile" : "another profile")")
            MainActor.assumeIsolated { self?.hostedSettings?.readBrowserSetup() }
        }
    }
    // The profile pages open in says it for itself; not heard yet, any other's yes will do.
    nonisolated static func allSites(_ by: [String: Bool], in profile: String?) -> Bool {
        by[profile ?? SafariProfiles.defaultMargin] ?? by.values.contains(true)
    }

    @discardableResult func chooseBrowser(_ value: String) -> Bool {
        let parts = value.split(separator: ":", maxSplits: 1).map(String.init)
        guard let id = parts.first, let b = Browsers.named(id),
              b.bundles.contains(where: { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) != nil }) else { return false }
        browserWaiting = nil
        let rows = browserSetup()["browsers"] as? [JSONObject] ?? []
        if rows.first(where: { $0["id"] as? String == id })?["state"] as? String != "ready" {
            browserWaiting = id
            return true
        }
        let profile = parts.count == 2 ? parts[1] : nil
        if let profile, !profilesOf(id).profiles.contains(profile) { return false }
        return setPageBrowser(id, profile: profile)
    }

    private func setPageBrowser(_ id: String, profile: String?) -> Bool {
        guard let browser = Browsers.named(id) else { return false }
        let spaces = library.spaces()
        let own = spaces.filter { $0.value["ownBrowser"] as? Bool == true }
        let n = spaces.count - own.count
        var words = "Web pages open in \(browser.name) now"
        if n > 0 { words += ", in \(n) \(n == 1 ? "space" : "spaces")" }
        words += "."
        if own.count == 1, let space = own.first, let name = space.value["name"] as? String,
           let other = space.value["browser"] as? String, let b = Browsers.named(other) { words += " \(name) stays with \(b.name)." }
        else if !own.isEmpty { words += " \(own.count) spaces keep their own." }
        var request: JSONObject = ["browser": id, "undo": ["words": words]]
        request["profile"] = profile
        let before = pageChoice["browser"] as? String ?? DefaultBrowser.chosen
        guard library.perform("browser.choose", request).ok else { return false }
        browserMove = nil
        if before != id {
            let count = ["pins", "favorites"].flatMap { library.liveValues($0).values }.filter {
                (($0 as? JSONObject)?["target"] as? JSONObject)?["browser"] as? String == before
            }.count
            if count > 0 { browserMove = ["from": before, "count": count, "browser": id] }
        }
        return true
    }

    // The space in front chooses the profile. A late hello must never open an
    // unexpected window after a timeout, or use another profile in its place.
    private func openBrowserSettings(_ b: Browser, bundle: String) {
        guard !options.harness, !PrivateCalls.inTests, !trial else { return }
        let id = b.id, token = UUID()
        let here = hosted?.window(nil).flatMap { library.space(ofWindow: $0.id) }
        let space = library.spaces().first { $0.id == here }?.value
        let selected = space?["browser"] as? String == id ? space : pageChoice
        let profile = selected?["browser"] as? String == id ? selected?["profile"] as? String : nil
        openingSettings[id] = (token, profile)
        browserStages[id] = "opening"
        hostedSettings?.readBrowserSetup()
        let running = { NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first { !$0.isTerminated } }
        // (Firefox starts with a window of its own first, closed again once its copy has linked.)
        DispatchQueue.main.asyncAfter(deadline: .now() + (b.developerMode == nil && running() == nil ? 30 : 10)) { [weak self] in self?.settingsOpened(id, token, false) }
        if b.developerMode != nil {
            if !showSettingsWhenReady(id) { Task { _ = await host?.start(bundleId: bundle) } }
            return
        }
        // Browsers whose own settings cannot be opened by extensions have a
        // Settings command. Find it by the menu shortcut in any language.
        Task { [weak self] in
            guard let self, let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle) else { return }
            // (Margin's own started where it may: opened by macOS it would be the person's, to be quit again before a page.)
            if running() == nil, SafariAX.trusted, let own = await host?.start(bundleId: bundle) { await host?.startWindowGone(own.pid) }
            if running() == nil { _ = try? await NSWorkspace.shared.openApplication(at: url, configuration: .init()) }
            guard let app = running(), openingSettings[id]?.token == token else { return }
            let opens = { [weak self] in
                let ok = await BrowserToolbarAX().settingsMenu(app.processIdentifier)
                self?.settingsOpened(id, token, ok)
            }
            if await host?.browserForPerson(bundle, opens) == true { return }
            await OpensOver.comes(bundle, pid: app.processIdentifier) {}
            await opens()
        }
    }

    @discardableResult func showSettingsWhenReady(_ id: String) -> Bool {
        guard let (token, profile) = openingSettings[id], browserStages[id] == "opening",
              let b = Browsers.named(id), let url = b.settingsPage,
              let link = links.values.map(\.connection).first(where: {
                  $0.isUp && $0.hello.browser == id && (profile == nil || $0.hello.profile == profile)
              }) else { return false }
        browserStages[id] = "showing"
        Task { [weak self] in
            await self?.inFront(b.bundle) {
                let answer = try? await link.request(type: "hostBrowserPage", payload: ["page": "settings", "url": url], windowId: nil) { request in
                    DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak pending = link] in _ = pending?.cancel(request) }
                }
                let opened = (answer?["result"] as? JSONObject)?["windowId"] != nil
                self?.settingsOpened(id, token, opened)
            }
        }
        return true
    }
    // A browser in front of Margin with what `opens` brings up there: Margin's own where that one runs, else the person's.
    private func inFront(_ bundle: String, _ opens: () async -> Void) async {
        if await host?.browserForPerson(bundle, opens) == true { return }
        await OpensOver.comes(bundle, opens)
    }

    private func settingsOpened(_ id: String, _ token: UUID, _ opened: Bool) {
        guard openingSettings[id]?.token == token else { return }
        openingSettings[id] = nil
        browserStages[id] = opened ? nil : "notOpened"
        hostedSettings?.readBrowserSetup()
    }

    // A check is an explicit request, never part of opening Settings. A closed browser starts through
    // the usual host. The next hello, or the answer from an existing link, completes that request.
    func checkBrowser(_ id: String, bundle: String) {
        guard !options.harness, !PrivateCalls.inTests else { return }
        let token = UUID()
        checkingBrowsers[id] = token
        browserStages[id] = "checking"
        hostedSettings?.readBrowserSetup()
        let link = links.values.first { $0.connection.isUp && $0.connection.hello.browser == id }?.connection
        Task { [weak self] in
            if let link {
                let answer = try? await link.request(type: "hostWindows", payload: [:], windowId: nil) { request in
                    DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak pending = link] in _ = pending?.cancel(request) }
                }
                if answer?["ok"] as? Bool == true { self?.answeredCheck(id, token: token) }
            } else {
                _ = await self?.host?.start(bundleId: bundle)
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in
            guard let self, self.checkingBrowsers[id] == token else { return }
            self.checkingBrowsers[id] = nil
            self.browserStages[id] = "silent"
            self.hostedSettings?.readBrowserSetup()
        }
    }

    func answeredCheck(_ id: String, token: UUID? = nil) {
        guard let current = checkingBrowsers[id], token == nil || token == current else { return }
        checkingBrowsers[id] = nil
        browserStages[id] = "answered"
        hostedSettings?.readBrowserSetup()
    }

    func moveSaved(_ from: String) {
        guard let offer = browserMove, offer["from"] as? String == from, let id = offer["browser"] as? String,
              pageChoice["browser"] as? String == id, let previous = Browsers.named(from) else { return }
        var payload: JSONObject = ["from": from, "browser": id, "undo": ["words": "Moved favorites and pinned tabs."]]
        payload["profile"] = pageChoice["profile"]
        guard let result = library.perform("browser.move", payload).result as? JSONObject,
              let moved = result["moved"] as? Int, let left = result["left"] as? Int else { return }
        browserMove = ["from": from, "browser": id, "done": "\(moved) moved." + (left > 0 ? " \(left) still open in \(previous.name) for now." : "")]
        hostedSettings?.readBrowserSetup()
    }

    // A Settings › Browser button, or a page card's: Margin.app registered with the browser again (its host files), the browser's
    // Extensions page opened (in the browser, as the person would: it runs outside Margin then), a browser open outside Margin
    // asked to quit (as its own Quit would; a question it asks is the person's), or that one shown to them, so they can answer
    // it. The rows are read again after.
    func browserFix(_ browser: String, _ action: String) {
        // (What it needs of macOS itself: `margin`.)
        if action == "cancel" {
            browserWaiting = nil
            hostedSettings?.readBrowserSetup()
            return
        }
        if action == "access" {
            guard !options.harness, !PrivateCalls.inTests else { return }
            library.bring("mark", ["action": "access"])
            SafariAX.deferCheck(false)
            SafariAX.askOnce()
            SystemSettings.access.open()
            stepCard.show(.access, met: { SafariAX.accessState == "on" }, done: { [weak self] in self?.backToSetUp(from: SystemSettings.bundle) })
            return
        }
        if action == "desktop" { return SystemSettings.desktop.open() }
        guard let b = Browsers.named(browser), case let bundle = browser == GeckoSetup.id ? GeckoSetup.bundle : b.bundle else { return }
        // (Only an instance Margin didn't start: Margin's own is quit with Margin, or as its last window closes.)
        let ours = host?.launchedPid(bundleId: bundle)
        let theirs = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).filter { $0.processIdentifier != ours }
        switch action {
        case "move":
            return moveSaved(browser)
        case "replace":
            guard NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle) == nil else { return }
            _ = library.perform("browser.replace", ["from": browser, "browser": "safari", "profile": NSNull(),
                "undo": ["words": "New pages open in Safari."]])
            hostedSettings?.readBrowserSetup()
            return
        case "settings":
            return openBrowserSettings(b, bundle: bundle)
        case "check":
            return checkBrowser(browser, bundle: bundle)
        case "get":
            guard !options.harness, let address = library.bring("download", ["browser": browser])["url"] as? String,
                  let url = URL(string: address),
                  let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: safariIdentifier), let cardFixes else { return }
            Task { await cardFixes.showsSafari { _ = try? await NSWorkspace.shared.open([url], withApplicationAt: app, configuration: .init()) } }
        case "register":
            Connector.installHostFiles()
        case "extensions":
            guard !options.harness, !PrivateCalls.inTests else { return }
            browserSetupBegun.insert(browser)
            if b.connector { Connector.installHostFiles() }
            if b.tabbed { safariExtensions(); break }
            guard let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle), let page = b.extensions.flatMap(URL.init(string:)) else { return }
            // (Firefox takes a signed file only: this copy's own, or the one on the release page, pressed there in Firefox.)
            let file = browser == GeckoSetup.id ? ExtensionFolder.signedFile ?? URL(string: "https://github.com/uniboxed/margin/releases/latest") : nil
            let store = b.developerMode != nil && browserWay(b) == "store" ? ChromiumSetup.store : nil
            let folder = b.developerMode == nil || store != nil ? nil : ExtensionFolder.current?.url
            if folder != nil { browserFolders.insert(browser) }
            Task {
                await inFront(bundle) { _ = try? await NSWorkspace.shared.open([file ?? store ?? page], withApplicationAt: app, configuration: .init()) }
                // (The folder to drag there, over it.)
                if let folder { await OpensOver.comes("com.apple.finder") { NSWorkspace.shared.activateFileViewerSelecting([folder]) } }
            }
            if !everLinked(browser) {
                browserStages[browser] = "waiting"
                DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in
                    guard let self, self.browserStages[browser] == "waiting", !self.everLinked(browser) else { return }
                    self.browserStages[browser] = "silent"
                    self.hostedSettings?.readBrowserSetup()
                }
            }
        case "quit":
            for app in theirs { app.terminate() }
            stage(browser, theirs.isEmpty ? nil : "quitting")
            if theirs.isEmpty { browserGone(browser) }
            DispatchQueue.main.asyncAfter(deadline: .now() + Self.quitAsks) { [weak self] in
                if theirs.contains(where: { !$0.isTerminated }) { self?.stage(browser, "asking") }
            }
        case "compact", "newTabs":
            guard browser == "safari", let wish = SafariSetup.Wish(rawValue: action) else { return }
            safariSets(wish)
        case "show":
            if let its = theirs.first { OpensOver.app(bundle, pid: its.processIdentifier) }
            stage(browser, nil) // (its question answered or not: the card says where it is again)
        default:
            return
        }
        Diagnostics.note("browser: \(b.name): \(action) asked")
        for delay in [1.0, 3.0] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.hostedSettings?.readBrowserSetup() }
        }
    }
    // The switch that lets Margin into a browser's private windows, for a private window's line about it: on the browser's own
    // page for Margin's extension, the person's to turn on. In a window over Margin's by its copy where one is linked, as its
    // settings are, else as its Extensions page opens from Settings.
    func privateSwitch(_ browser: String) {
        guard let b = Browsers.named(browser) else { return }
        Diagnostics.note("private windows: \(b.name)'s switch for Margin asked for")
        guard !options.harness, !PrivateCalls.inTests else { return }
        if b.tabbed { cardFixes?.fix("off"); return }
        let bundle = browser == GeckoSetup.id ? GeckoSetup.bundle : b.bundle
        guard let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle), let address = Self.privateSwitchPage(b), let page = URL(string: address) else { return }
        let link = b.developerMode == nil ? nil : links.values.map(\.connection).first { $0.isUp && $0.hello.browser == browser }
        Task {
            await inFront(bundle) {
                if let link {
                    let answer = try? await link.request(type: "hostBrowserPage", payload: ["page": "settings", "url": address], windowId: nil) { request in
                        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak pending = link] in _ = pending?.cancel(request) }
                    }
                    if (answer?["result"] as? JSONObject)?["windowId"] != nil { return }
                }
                _ = try? await NSWorkspace.shared.open([page], withApplicationAt: app, configuration: .init())
            }
        }
    }
    // Chrome's, Edge's and Brave's page for that extension alone has the switch on it; Firefox's list has none of its own.
    nonisolated static func privateSwitchPage(_ b: Browser) -> String? {
        b.extensions.map { b.developerMode == nil ? $0 : "\($0)/?id=\(ChromiumSetup.extensionId)" }
    }

    // A private window in a browser that's open outside Margin, the person's own: there, by its own menu, and it in front.
    func privateOutside(_ browser: String) async -> PrivateMenu {
        guard let b = Browsers.named(browser), let key = b.privateKey else { return .unread }
        let ours = host.map { h in b.bundles.compactMap { h.launchedPid(bundleId: $0) } } ?? []
        guard let app = b.bundles.lazy.flatMap({ NSRunningApplication.runningApplications(withBundleIdentifier: $0) }).first(where: { !ours.contains($0.processIdentifier) }) else { return .unread }
        let said = await PrivateDoorAX().menu(app.processIdentifier, key: key, press: true)
        if said == .ready, let bundle = app.bundleIdentifier { OpensOver.app(bundle, pid: app.processIdentifier) }
        return said
    }
    // A browser asked to quit that's still there after this long may be asking the person something.
    private static let quitAsks = 5.0
    private func stage(_ browser: String, _ why: String?) {
        browserStages[browser] = why
        hostedSettings?.readBrowserSetup()
        _ = hosted?.uiRequest("outside.quitting", ["browser": browser, "why": why ?? NSNull()]) }
    private func browserGone(_ browser: String) {
        browserStages[browser] = nil
        hostedSettings?.readBrowserSetup()
        _ = hosted?.uiRequest("outside.gone", ["browser": browser]) }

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
