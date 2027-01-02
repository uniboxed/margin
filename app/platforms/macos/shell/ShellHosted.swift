// Margin's own window in the shell (MarginWindow.swift, MarginWindowController.swift; docs/MARGIN-APP.md phase 2).
//
// The windows draw the library (LibraryWindowSource, HostedSession.swift, made in ShellHostedGlue.swift).
// DataSetWindowSource gives the settings and site icons each draw of the library's takes (`drawnText`, their text kept
// between their changes): Margin's own, kept in the library's set (the core's session/app_settings.rs; overlay
// retirement's C, 2026-12-02). They were seeded there once from what a window drew before (one browser profile's
// lasting data set, DataSets.swift, read only, with what was changed in Margin's window over it: the app's defaults,
// `SettingsKeeper` and `ThemeSettingsKeeper`, read for the seed and no longer written), every set's site icons with it.

import AppKit

// Where the theme settings changed in Margin's window were kept before the library's set had them: read once, for the
// seed (never written now). The app's: its defaults (`MarginWindowThemeSettings`: { theme id: { setting: a number, a string or a switch } }); a
// test's or the harness's: none (in memory only).
struct ThemeSettingsKeeper {
    var read: () -> [String: JSONObject]
    var write: ([String: JSONObject]) -> Void

    static let key = "MarginWindowThemeSettings"
    static let appDefaults = ThemeSettingsKeeper(
        read: { clean(UserDefaults.standard.dictionary(forKey: key) ?? [:]) },
        write: { UserDefaults.standard.set(clean($0), forKey: key) })

    // Only what a theme's settings are, within their limits: the core's (session/window_source.rs `clean_theme_settings`).
    static func clean(_ raw: [String: Any]) -> [String: JSONObject] {
        (SessionRules.call(["rule": "cleanThemeSettings", "raw": raw])["themes"] as? [String: JSONObject]) ?? [:]
    }
}

// Margin's settings changed in Margin's window (updateSettings) before the library's set had them: the app's defaults
// (`MarginWindowSettings`: { setting: a number, a string, a switch or a list of strings }); a test's or the harness's: none.
// Read once, for the seed (never written now). Only Margin's own keys (no `themes`: each theme's are ThemeSettingsKeeper's).
struct SettingsKeeper {
    var read: () -> JSONObject
    var write: (JSONObject) -> Void

    static let key = "MarginWindowSettings"
    static let appDefaults = SettingsKeeper(
        read: { clean(UserDefaults.standard.dictionary(forKey: key) ?? [:]) },
        write: { UserDefaults.standard.set(clean($0), forKey: key) })

    // The settings as they're kept, within their limits: the core's (session/window_source.rs `clean_settings`).
    static func clean(_ raw: [String: Any]) -> JSONObject {
        (SessionRules.call(["rule": "cleanSettings", "raw": raw])["settings"] as? JSONObject) ?? [:]
    }
}

// Margin as macOS's default browser (docs/LINK-ROUTING.md): read as macOS says it (the app that opens an https address),
// set through NSWorkspace (macOS asks the person to confirm), the browser it was before made the default again when it's
// turned off (Safari with none known). Margin's settings carry it as `defaultBrowser`, read from macOS each time, never kept.
struct LinkBrowser {
    var read: () -> Bool?
    var set: (_ on: Bool, _ done: @escaping @MainActor () -> Void) -> Void

    static let safari = "com.apple.Safari"
    static let beforeKey = "browserBeforeMargin" // (Margin's own defaults: the default browser's bundle id as Margin took over)
    // Which of the browsers here gets the links back: the one before Margin while it's still on this Mac, else Safari.
    static func back(before: String?, isHere: (String) -> Bool) -> String {
        before.flatMap { isHere($0) ? $0 : nil } ?? safari
    }
    private static var now: String? {
        URL(string: "https://example.com/").flatMap { NSWorkspace.shared.urlForApplication(toOpen: $0) }.flatMap { Bundle(url: $0)?.bundleIdentifier }
    }
    static let system = LinkBrowser(
        read: { now.map { $0 == Bundle.main.bundleIdentifier } },
        set: { on, done in
            let finish: @Sendable () -> Void = { DispatchQueue.main.async { MainActor.assumeIsolated { done() } } }
            if on, let before = now, before != Bundle.main.bundleIdentifier { UserDefaults.standard.set(before, forKey: beforeKey) }
            let other = back(before: UserDefaults.standard.string(forKey: beforeKey)) { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) != nil }
            guard let app = on ? Bundle.main.bundleURL : NSWorkspace.shared.urlForApplication(withBundleIdentifier: other) else { return finish() }
            let name = on ? "Margin" : other
            // (macOS's own question, once: the http scheme's change makes it the web browser, https with it; https asked
            // only when it didn't follow.)
            NSWorkspace.shared.setDefaultApplication(at: app, toOpenURLsWithScheme: "http") { error in
                if let error { Diagnostics.note("default browser: \(name) not made the default (\(error.localizedDescription))") }
                let https = URL(string: "https://example.com/").flatMap { NSWorkspace.shared.urlForApplication(toOpen: $0) }
                guard error == nil, https?.standardizedFileURL != app.standardizedFileURL else { return finish() }
                NSWorkspace.shared.setDefaultApplication(at: app, toOpenURLsWithScheme: "https") { _ in finish() }
            }
        })
}

final class DataSetWindowSource {
    let data: DataSets
    // Where Margin's own settings and site icons are kept (its set: the core's session/app_settings.rs).
    let library: Library
    // The profile whose settings a window drew before the library's set had them (the seed's; asked when it runs).
    let pick: () -> DataProfile?
    var onChange: (() -> Void)?
    // The keys Margin holds may have changed (a setting changed here, or the seed): the shell's
    // (ShellHostedGlue.swift `hostedKeysChanged`), which holds `keyBindings` again at once.
    var onKeys: (() -> Void)?
    // A setting was kept (any of `updateSettings`/`updateThemeSettings`): the session tells the core, whose copies'
    // page features follow Margin's own settings (core session/page_settings.rs).
    var onSettings: (() -> Void)?
    // Quick windows draw independently of the full settings page.
    var onHighlights: (() -> Void)?
    // The theme chosen in Margin's own Settings (nil: none chosen).
    var chosenTheme: String? { drawnSettings["theme"] as? String }

    private let keeper: ThemeSettingsKeeper?
    private let settingsKeeper: SettingsKeeper?
    private var seeded = false
    // Margin as macOS's default browser (nil: not said, a test's): read again when Margin comes in front (it may have
    // been changed in System Settings) and once a change asked here is over.
    var defaultBrowser: LinkBrowser? {
        didSet {
            readDefaultBrowser()
            if defaultBrowser != nil, active == nil {
                active = NotificationCenter.default.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
                    MainActor.assumeIsolated { self?.readDefaultBrowser(); self?.readWindowLogin(); self?.readBrowserSetup() }
                }
            }
        }
    }
    var windowLogin = false { didSet { readWindowLogin() } }
    private var loginNow: (on: Bool, needsApproval: Bool)?
    private func readWindowLogin() {
        guard windowLogin else { return }
        let now = WindowLogin.state
        guard now.on != loginNow?.on || now.needsApproval != loginNow?.needsApproval else { return }
        loginNow = now
        edits += 1
        onChange?()
    }
    private var isDefaultBrowser: Bool?
    // What was asked of macOS while its own question is up (drawn as `defaultBrowserPending`: Settings says what it waits for).
    private var askedDefaultBrowser: Bool?
    private var active: NSObjectProtocol?
    private func readDefaultBrowser(settled: Bool = false) {
        let now = defaultBrowser?.read(), asked = settled ? nil : askedDefaultBrowser
        guard now != isDefaultBrowser || asked != askedDefaultBrowser else { return }
        (isDefaultBrowser, askedDefaultBrowser) = (now, asked)
        edits += 1
        onChange?()
    }

    // Settings › Browser's facts (Shell.browserSetup; nil: not said, a test's), read again when Margin comes in front, a
    // copy of Chrome's or Edge's links or goes, and after a fix; the browser chosen there (Shell.chooseBrowser).
    var browserSetup: (() -> JSONObject)? { didSet { readBrowserSetup() } }
    var chooseBrowser: ((String) -> Bool)?
    private var browserSetupNow: JSONObject?
    func readBrowserSetup() {
        let now = browserSetup?()
        guard (now as NSDictionary?) != (browserSetupNow as NSDictionary?) else { return }
        browserSetupNow = now
        edits += 1
        onChange?()
    }

    // Margin's own updates as Settings › Apps & Startup draws them, and its two choices (updates/ShellUpdates.swift; nil: a test's).
    var updates: ShellUpdates? { didSet { updatesChanged() } }
    // Its error reports, for their switch there (ErrorReports.swift; nil: no switch).
    var errors: ErrorReports? { didSet { updatesChanged() } }
    func updatesChanged() {
        edits += 1
        onChange?()
    }

    init(data: DataSets, library: Library, pick: @escaping () -> DataProfile?, keeper: ThemeSettingsKeeper? = nil, settingsKeeper: SettingsKeeper? = nil) {
        self.data = data
        self.library = library
        self.pick = pick
        self.keeper = keeper
        self.settingsKeeper = settingsKeeper
        seed()
        // (A hosted page's icon comes as its copy's `hostIcon`, kept by the core in the library's set, heard below.)
        // (A theme's change taken back, a setting put back by Margin's undo, a theme made: kept by the core itself.)
        library.observe { [weak self] collections in
            guard let self else { return }
            if collections.contains("siteIcons") { self.iconsRev += 1 }
            let settings = !collections.isDisjoint(with: ["settings", "themeSettings", "madeThemes"])
            guard settings || collections.contains("siteIcons") else { return }
            if settings { self.edits += 1 }
            self.onChange?()
            guard settings else { return }
            self.onSettings?()
            if collections.contains("settings") {
                self.onKeys?()
                self.onHighlights?()
            }
        }
    }

    // Once (the core's `seed_from_sets`): the settings a window drew before, into the library's set; a picked set that
    // can't be read yet is tried again at the data's next change.
    private func seed() {
        guard !seeded else { return }
        seeded = library.settingsSeeded
        guard !seeded else { return }
        let ui: JSONObject = settingsKeeper?.read() ?? [:]
        let uiThemes = (keeper?.read() ?? [:]) as JSONObject
        guard library.seedSettings(from: data, picked: pick(), ui: ui, uiThemes: uiThemes) else { return }
        seeded = true
        edits += 1
        iconsRev += 1
        onChange?()
        onKeys?()
        onHighlights?()
    }

    // What each draw of the library's takes: the settings, with each theme's own under `themes`, and the site icons.
    func settingsAndIcons() -> (settings: JSONObject, icons: JSONObject) { (drawnSettings, library.liveValues("siteIcons")) }

    // The same as each draw's text (`"settings":…,"favicons":…`, which the core splices into the library's state:
    // LibraryWindowSource), each part made again only when what it reads may have changed: a setting changed here, the seed,
    // macOS's default browser; an icon taken.
    func drawnText(icons: Bool = true) -> String {
        let settings: String
        if let kept = drawn, kept.edits == edits { settings = kept.text } else {
            settings = library.settingsTail(extra: extra)
            drawn = (edits, settings)
            textsMade += 1
        }
        guard icons else { return settings }
        if let kept = iconsDrawn, kept.rev == iconsRev { return settings + "," + kept.text }
        let text = library.iconsTail()
        iconsDrawn = (iconsRev, text)
        return settings + "," + text
    }
    private var drawn: (edits: Int, text: String)?
    private var iconsDrawn: (rev: Int, text: String)?
    private var edits = 0 // what the settings' text reads changed (`perform`, the seed, the default browser)
    private(set) var iconsRev = 0 // (an icon taken, the seed)
    private(set) var textsMade = 0 // (the tests')
    // (The settings alone: a UI request's, a search's engine and the favorites' scope.)
    var drawnSettings: JSONObject { library.settings(extra: extra) }
    // This start's JavaScript JIT for Margin's pages, for Settings › Tabs (OverlayPages `jit`; nil: not said, a source a test made).
    var pageJIT: () -> String? = { nil }
    // (As macOS says it now, and the pages' JIT as this start has it: never kept.)
    private var extra: JSONObject {
        var out: JSONObject = [:]
        if let loginNow {
            out["openAtSignIn"] = loginNow.on
            out["openAtSignInTurnedOff"] = loginNow.needsApproval
        }
        if let on = isDefaultBrowser { out["defaultBrowser"] = on }
        if let on = askedDefaultBrowser { out["defaultBrowserPending"] = on }
        if let jit = pageJIT() { out[OverlayJIT.stateKey] = jit }
        if let setup = browserSetupNow { out["browserSetup"] = setup }
        if let updates { out["updates"] = updates.view }
        if let errors { out["errorReports"] = errors.answer == true }
        return out
    }

    // The keys Margin holds, from these settings (the ones Settings shows and edits; the core's `settings_bindings`:
    // a key changed in Margin's Settings, an app key turned off, the defaults under them), made again only when what
    // they're read from may have changed, as `drawnText`.
    var keyBindings: [Combo: AppCommand] {
        if let kept = keys, kept.edits == edits { return kept.bindings }
        let bindings = ShortcutSet.bindings(settings: drawnSettings)
        keys = (edits, bindings)
        return bindings
    }
    private var keys: (edits: Int, bindings: [Combo: AppCommand])?

    // A settings request of the UI's (the core's `settings` route: core/session/ui.rs), kept in the library's set (the
    // core's `app_settings::perform`) and drawn again.
    @discardableResult func perform(_ type: String, _ payload: JSONObject) -> JSONObject? {
        guard type == "updateSettings" || type == "updateThemeSettings" else { return nil }
        var payload = payload
        if type == "updateSettings", var patch = payload["patch"] as? JSONObject {
            if let on = patch.removeValue(forKey: "openAtSignIn") as? Bool, windowLogin {
                WindowLogin.set(on)
                loginNow = nil
                readWindowLogin()
            }
            // (Margin as the default browser: macOS's own setting, changed through macOS, never kept.)
            if let on = patch.removeValue(forKey: "defaultBrowser") as? Bool, let defaultBrowser {
                Diagnostics.note("default browser: Margin \(on ? "" : "no longer ")asked to be macOS's default browser")
                askedDefaultBrowser = on
                edits += 1
                onChange?()
                defaultBrowser.set(on) { [weak self] in self?.readDefaultBrowser(settled: true) }
            }
            // (The browser web pages open in: the app's own defaults, never the library's set: Settings › Browser.)
            if let id = patch.removeValue(forKey: "webBrowser") as? String, let chooseBrowser {
                if chooseBrowser(id) { browserSetupNow = nil; readBrowserSetup() }
            }
            // (Margin's own updates: kept with them.)
            if let channel = patch.removeValue(forKey: "updateChannel") as? String { updates?.updates.setChannel(channel) }
            if let on = patch.removeValue(forKey: "updateDownloads") as? Bool { updates?.updates.setByItself(on) }
            if let on = patch.removeValue(forKey: "errorReports") as? Bool { errors?.answers(on) }
            payload["patch"] = patch
        }
        guard library.performSetting(type, payload) else { return ["ok": false, "error": "Nothing changed."] }
        edits += 1
        onChange?()
        onSettings?()
        if type == "updateSettings" {
            onKeys?()
            if (payload["patch"] as? JSONObject)?["instantHighlights"] != nil { onHighlights?() }
        }
        return ["ok": true, "result": true]
    }
}

extension Shell {
    // The profile Margin's window shows: a linked copy's (the first, by its key), else one of the browser Margin
    // was last linked with, else any; only one with spaces in its set. Nil: none (Personal, empty).
    func hostedProfile() -> DataProfile? {
        // (The choice is the core's: session/window_source.rs `hosted_profile`.)
        let sets: [JSONObject] = data.profiles().map { ["browser": $0.browser, "profile": $0.profile, "hasSpaces": !data.values("spaces", of: $0).isEmpty] }
        let linked: [JSONObject] = links.values.filter { $0.connection.isUp }.map { ["browser": $0.connection.hello.browser, "profile": $0.connection.hello.profile] }
        let r = SessionRules.call(["rule": "hostedProfile", "sets": sets, "linked": linked, "lastBrowser": options.lastBrowser()])
        guard let p = r["profile"] as? JSONObject, let browser = p["browser"] as? String, let profile = p["profile"] as? String else { return nil }
        return DataProfile(browser: browser, profile: profile)
    }

    // The theme Margin's window draws (a package's JSON): the one its settings choose (`hostedSettings`: what was
    // chosen in Margin's own Settings, else the profile's set), an imported one or a built-in Margin carries; with none
    // chosen, a linked copy's package; nil: Arcadia, bundled with the page.
    // A window's (`spaceTheme`: the theme of the space it shows, the library's `spaceTheme(window:)`): that one first
    // (2026-11-20: a theme per space), when Margin has that theme (an imported one removed since: the next one
    // down).
    func hostedTheme(spaceTheme own: String? = nil) -> String? {
        // (The choice is the core's: session/window_source.rs `hosted_theme`; its package read here.)
        let message = themeMessage
        let chosen = hostedSettings?.chosenTheme
        let profile = hostedProfile().flatMap { data.values("settings", of: $0)["theme"] as? String }
        let has = [own, chosen, profile].compactMap { $0 }.filter { message($0) != nil }
        let linked: [JSONObject] = links.map { ["key": $0.key, "sent": $0.value.theme != nil] }
        let r = SessionRules.call(["rule": "hostedTheme", "space": own ?? NSNull(), "chosen": chosen ?? NSNull(), "profile": profile ?? NSNull(), "has": has, "linked": linked])
        if let id = r["has"] as? String { return message(id) }
        if let key = r["linked"] as? String { return links[key]?.theme }
        return builtinThemes.message("arcadia")
    }

    // A theme's package by the name it's worn under: an imported one, a built-in, or the built-in a theme made here is
    // drawn with.
    private func themeMessage(_ id: String) -> String? { userThemes.store.message(id) ?? builtinThemes.message(library.themeBase(id)) }

    // The name the package `hostedTheme` gives is worn under, where that's a theme made here; nil: the package's own.
    func hostedThemeWorn(spaceTheme own: String? = nil) -> String? {
        let id = [own, hostedSettings?.chosenTheme].compactMap { $0 }.first { themeMessage($0) != nil }
        return id.flatMap { library.themeBase($0) == $0 ? nil : $0 }
    }

    // Margin's windows, made once.
    @discardableResult
    func makeMarginWindows(options windowOptions: MarginWindows.Options? = nil) -> MarginWindows {
        if let marginWindows { return marginWindows }
        StartTrace.mark("Margin's windows being made")
        var o = windowOptions ?? MarginWindows.Options()
        o.singleSpace = HostDestination.singleSpace && !options.harness && options.privateResolver != nil || PublicOnly.on
        o.harness = o.harness || options.harness
        // (Every app and page an ordinary window on a Desktop of Margin's own: decisions/2026-12-23-own-desktop.md. Where
        // nothing is hosted, macOS before 27, its window is in a full screen of its own.)
        if windowOptions == nil { o.onDesktop = !o.harness && HostDestination.hostsAppsHere }
        // (How Margin's window is kept in front of what it hosts: `defaults write com.unibox.margin MarginFront order`
        // for the ordering way; unset or anything else: its level, the ordering way if the window server doesn't hold it.)
        if !o.harness, windowOptions == nil, UserDefaults.standard.string(forKey: FrontMechanism.key) == FrontMechanism.order.rawValue { o.front = .order }
        let source = makeHostedSource()
        sayThemesToLibrary()
        StartTrace.mark("the library's session made")
        let windows = MarginWindows(pages: pages, source: source, options: o)
        windows.theme = { [weak self] _, own in self?.hostedTheme(spaceTheme: own) }
        windows.themeWorn = { [weak self] own in self?.hostedThemeWorn(spaceTheme: own) }
        windows.cleanTheme = { [weak self] package in self?.builtinThemes.clean(package) }
        windows.themes = { [weak self] in self?.themesListJSON ?? "[]" }
        windows.shareCSS = { [weak self] id in
            guard let message = self?.shareableTheme(id),
                  let theme = try? JSONSerialization.jsonObject(with: Data(message.utf8)) as? JSONObject else { return nil }
            return theme["css"] as? String
        }
        OwnFonts.package = { [weak self] id in self?.builtinThemes.message(id) } // (an imported theme's type never reaches a window of Margin's)
        // (Margin's own too: a theme made here is drawn in the store with the one it's made of.)
        windows.themePackage = { [weak self] id in ThemeStore.idOK(id) ? self?.userThemes.store.message(id) ?? self?.builtinThemes.message(id) : nil }
        windows.profiles = { [weak self] in self?.profilesJSON() ?? "null" }
        windows.background = { [weak self] type, payload in await self?.performBackground(type, payload) ?? ["ok": false, "error": "Pictures aren’t available here."] }
        windows.browser = options.lastBrowser()
        // (A download is a page's of Margin's while Margin or an app it hosts is in front: Downloads.swift.)
        windows.downloads.inFront = { [weak self] in
            guard let self, let front = apps.frontPid else { return false }
            return front == ProcessInfo.processInfo.processIdentifier || host?.pids.contains(front) == true
        }
        windows.downloads.privateOpen = { [weak self] in self?.host?.privateLately == true }
        if !o.harness { windows.downloads.start() }
        // (Picture in picture's buttons: the core's, as a window's page's `pip.*` are: margin-core session/pip.rs.)
        windows.pip.perform = { [weak self] name, arg in _ = self?.hosted?.uiRequest(name, arg) }
        // (The quick windows' bars, QuickBar.swift: the theme and the profiles' names their page draws with, their
        // buttons for the core (margin-core session/quick.rs), their windows never the host's.)
        let bars = windows.quickBars
        bars.instantHighlights = { [weak self] in self?.hostedSettings?.drawnSettings["instantHighlights"] as? Bool == true }
        hostedSettings?.onHighlights = { [weak bars] in bars?.highlightsChanged() }
        bars.sky = { [weak self] in self?.skyLight }
        bars.excluded = { [weak self] in Set(self?.host?.hosts.values.map(\.window) ?? []) }
        bars.unseen = { [weak self] in self?.host?.unseen ?? [] }
        bars.spaces = { [weak self] n in self?.host?.sys.spaces(window: n) }
        windows.isShown = { [weak self] n in
            guard let sys = self?.host?.sys, let its = sys.spaces(window: n), let first = its.first, let shown = sys.currentSpace(onDisplayOf: first) else { return nil }
            return its.contains(shown)
        }
        windows.spaceOf = { [weak self] n in self?.host?.sys.spaces(window: n).flatMap { $0.count == 1 ? $0[0] : nil } }
        bars.isShown = { [weak windows] n in windows?.isShown(n) }
        bars.theme = { [weak windows] in
            guard let windows, let c = windows.front ?? windows.controllers.first else { return nil }
            return windows.theme(c.id, windows.source.spaceTheme(window: c.id))
        }
        bars.cleanTheme = { [weak self] package in self?.builtinThemes.clean(package) }
        bars.profiles = { [weak self] in self?.profilesJSON() ?? "null" }
        bars.perform = { [weak self] id, name, arg in self?.quickBarPressed(id, name, arg) }
        bars.becomesFront = { [weak self] pid, window in self?.host?.sys.becomesFront(pid: pid, window: window) == true }
        bars.takesKeys = { [weak self] pid, window, alone in
            if alone { self?.host?.sys.takesKeys(pid: pid, window: window) } else { self?.host?.givesFront(to: pid) }
        }
        bars.onWindows = { [weak self] numbers in
            self?.host?.quickWindows = numbers
            self?.updateHostedKeys()
        }
        bars.onGone = { [weak self] id, window, pid, frame in self?.quickWindowClosed(id, window, of: pid, at: frame) }
        windows.stepsUp = { [weak self] in self.map { $0.startQuietly && ["waiting", "open"].contains($0.library.startMark["is"] as? String ?? "") } ?? false }
        windows.allowed = { [weak self] in self?.entersWhole() }
        if o.onDesktop, !o.harness, !startQuietly || DesktopCalls.allowed {
            windows.own = ownAhead ?? makeOwnDesktop()
            ownAhead = nil
        }
        marginWindows = windows
        joinHosted(windows)
        if let host { join(host, windows) }
        followLinkedFolders() // (the themes loaded unpacked: their folders followed again)
        Diagnostics.note("Margin's window: its settings read from \(hostedProfile().map(\.key) ?? "no data set yet")")
        return windows
    }

    // Links another app opened, Margin the default browser (docs/LINK-ROUTING.md): each opened by the session (margin-core
    // session/links.rs: a link rule's space, else the one in front). In Margin, the core shows the card or a new item there;
    // elsewhere it may open a small window where the person is, and Margin's own is shown (`show`) only when it didn't.
    // Addresses never logged.
    func opens(_ links: [String], show: @escaping @MainActor () -> Void) {
        guard !links.isEmpty, marginWindows?.quitting != true else { return }
        let facts = linkFacts()
        Diagnostics.note("\(links.count) link(s) from another app (the person \(facts.front == "margin" ? "in Margin" : facts.front.isEmpty ? "where Margin's window has to come" : "elsewhere")): opened by Margin")
        guard facts.front == "elsewhere", linksDecided else {
            show()
            // (Margin's window shown for it: never a small one then; in Margin, the card.)
            return openLinks(links, facts: facts.front == "margin" ? facts : LinkFacts())
        }
        quickLinks(+links.count)
        openLinks(links, facts: facts) { [weak self] way, frame, quickId in
            guard way == "quick", let frame else { self?.quickLinks(-1); if way != "quick" { show() }; return }
            self?.frontQuickWindow(frame, quickId: quickId) { self?.quickLinks(-1) }
        }
    }

    // Where the person is as a link from another app comes: in Margin when one of its windows is on the active Space and they
    // were in Margin or an app it shows there (LinkFront.swift), or on its display at all with Margin on the Desktop
    // (`MarginWindows.linkCame`); and the display area they're on.
    func linkFacts() -> LinkFacts {
        let onScreen = marginWindows?.controllers.contains { $0.window.isVisible && $0.onCurrentSpace() } ?? false
        let front = linkFront.front(marginOnScreen: onScreen, shownApps: linkFront.shown()), area = LinkFront.area()
        linkFront.area = area
        guard let windows = marginWindows, windows.desktop != nil else { return LinkFacts(front: front, area: area) }
        switch windows.linkCame() {
        case .own: return LinkFacts()
        case .margin: return LinkFacts(front: "margin", area: area)
        case .elsewhere: return LinkFacts(front: front, area: area)
        }
    }
    func hearsFronts() {
        linkFront.shown = { [weak self] in Set((self?.host?.visible.keys).map { keys in keys.compactMap { self?.host?.hosts[$0]?.pid } } ?? []) }
        linkFront.start()
    }

    // A quick window its browser made (docs/LINK-ROUTING.md): its bar made over it (QuickBar.swift; its window never the
    // host's from now), then in front with the keys where the person is (LinkFront).
    // Links on their way to quick windows (+n as they're handed over, -1 as each is known or not one).
    func quickLinks(_ n: Int) {
        guard let host else { return }
        host.quickPending = max(0, host.quickPending + n)
    }

    func frontQuickWindow(_ frame: CGRect, quickId: String?, known: @escaping @MainActor () -> Void = {}) {
        let bundle = host?.options.safariBundle ?? LinkBrowser.safari
        let before = linkFront.cameFrom ?? linkFront.frontApp()
        if let quickId { quickFrom[quickId] = before }
        // (Its bar made as its window is found by its number, the host told it's never its own: until then the host
        // adopts no window (HostEngine.quickPending). A new window of an app that isn't active is ordered in only as it's
        // brought in front, so it's brought in front at once and looked for meanwhile.)
        let number = LinkFront.WindowNumber()
        if let quickId { marginWindows?.quickBars.numbers[quickId] = number }
        if let quickId, let bars = marginWindows?.quickBars { bars.made(quickId, frame: frame, bundle: bundle) { number.value = $0; known() } } else { known() }
        LinkFront.front(bundle: bundle, frame: frame, area: linkFront.area, number: number,
                        alone: NSScreen.screens.count > 1 ? { [weak self] in self?.host?.givesFront(to: $0, $1) == true } : nil) { [weak self] said in
            Diagnostics.note("link: the quick window \(said)")
            if let quickId { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { MainActor.assumeIsolated { self?.marginWindows?.quickBars.numbers[quickId] = nil } } }
            // (Only the active app may make another one that. Margin isn't always: its window in view on another display, it gave the
            // keys to the app shown there.)
            if said == "in front", let its = QuickBars.running(bundle)?.processIdentifier {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in
                    let now = NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0
                    if now == ProcessInfo.processInfo.processIdentifier || self?.linkFront.shown().contains(now) == true, let host = self?.host, !host.givesFront(to: its, number.value) { host.givesFront(to: its) }
                }
            }
            // (Not brought in front: the app the person was in given back the front the link's open took from it, so
            // nothing of theirs changes but the new window.)
            guard said != "in front", let before, before != ProcessInfo.processInfo.processIdentifier,
                  NSApp.isActive || self?.linkFront.shown().contains(NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0) == true else { return }
            NSRunningApplication(processIdentifier: before)?.activate()
        }
    }

    // A small window closed (⌘W, its button): the app the link came from is in front again, as what's behind any window that
    // closes. Left to macOS its browser stayed the front app with no window there, all its others Margin's pages on another
    // Desktop (2026-12-23). (One opened in Margin goes only once Margin is in front.)
    private func quickWindowClosed(_ quickId: String, _ window: Int, of browser: pid_t, at frame: CGRect, looks: Int = 60) {
        let list = CGWindowSource().onScreen() ?? []
        if looks > 0, list.contains(where: { $0.number == window }) {
            return DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in self?.quickWindowClosed(quickId, window, of: browser, at: frame, looks: looks - 1) }
        }
        let from = quickFrom.removeValue(forKey: quickId)
        guard let host, let desktop = marginWindows?.desktop, host.isFront(browser) else { return }
        // (Margin in view too, on another display: its pages there are none of the person's.)
        let mine = desktop.here ? Set(host.hosts.values.map(\.window)) : []
        guard !desktop.here || !host.placement.display.contains(CGPoint(x: frame.midX, y: frame.midY)), !list.contains(where: { $0.pid == browser && $0.isWindow && !mine.contains($0.number) }) else { return }
        let others = list.filter { w in
            w.isWindow && w.pid != getpid() && !host.pids.contains(w.pid) && NSRunningApplication(processIdentifier: w.pid)?.activationPolicy == .regular
        }
        guard let next = others.first(where: { $0.pid == from }) ?? others.first else { return }
        host.givesFront(to: next.pid)
        Diagnostics.note("link: the quick window closed: \(next.pid == from ? "the app it came from" : "the app behind it") in front again")
    }

    // A press on a quick window's bar (QuickBar.swift): the core's (session/quick.rs `quick_press`: Open in, close, the
    // link copied: the pasteboard written as the UI's requests' are).
    func quickBarPressed(_ quickId: String, _ name: String, _ arg: JSONObject) {
        let kind: String
        switch name {
        case "quickBar.close": kind = "quick.close"
        case "quickBar.copy": kind = "quick.copy"
        case "quickBar.open": kind = "quick.open"; windowForQuick()
        default: return
        }
        var payload: JSONObject = ["quickId": quickId]
        if let space = arg["spaceId"] as? String, space.count <= 128 { payload["spaceId"] = space }
        let reply = hosted?.uiRequest(kind, payload) ?? [:]
        if let url = reply["pasteboard"] as? String {
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(url, forType: .string)
        }
        Diagnostics.note("quick bar \(quickId): \(name) (\((reply["value"] as? JSONObject)?["ok"] as? Bool == false ? "refused" : "done"))")
    }

    // Open in ⟨space⟩ (its bar's button, ⌘O, ⌘↩ in its page) puts the page in Margin's window. With Margin hidden, or its last
    // normal window closed, that comes first, as for a link (`opens`).
    func windowForQuick() {
        guard let windows = marginWindows, windows.hidden || NSApp.isHidden || windows.lastNormal == nil else { return }
        let hidden = NSApp.isHidden
        if hidden { NSApp.unhide(nil) }
        showMarginWindow(normal: true)
        if hidden { host?.givesFront(to: getpid()) } // (macOS refuses Margin's own asking while Safari is the active app)
    }

    // ⌘O in a quick window (its key held only while one has the keys): Open in ⟨space⟩, as its bar's button.
    // (Margin's till ⌘ is let go: held a little long the key repeats, and Safari, in front with the page by then, put its Open
    // panel up for each repeat, 2026-12-28.)
    func quickOpenKey() {
        guard !quickOpenHeld else { return }
        quickOpenHeld = true
        letsQuickOpenGo()
        guard let id = marginWindows?.quickBars.front(appPid: apps.frontPid) else { return Diagnostics.note("⌘O: no quick window in front: nothing") }
        quickBarPressed(id, "quickBar.open", [:])
    }
    private func letsQuickOpenGo(looks: Int = 50) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in
            guard let self else { return }
            if looks > 0, CGEventSource.flagsState(.combinedSessionState).contains(.maskCommand) { return letsQuickOpenGo(looks: looks - 1) }
            quickOpenHeld = false
            updateHostedKeys()
        }
    }

    // Opened by hand, or again: Margin's menu bar, and its window in front (a new one if none is open).
    // (What the last run left there is no sign that its Desktop is the person's by now, one of their own apps it had taken in
    // neither: read before its recovery is through with them.)
    private func makeOwnDesktop() -> OwnDesktop {
        let left = HostMarker.read(hostMarkerURL)?.pids ?? []
        return OwnDesktop { left }
    }
    // Its own Desktop is the longest wait of a start, most of it macOS's: asked for before Margin's session and its window are
    // made, which takes as long as the cover's fade. (What it tells is heard by then: nothing comes of it in this turn.)
    private func asksDesktop() {
        guard !startQuietly || DesktopCalls.allowed, marginWindows == nil, ownAhead == nil, !options.harness, HostDestination.hostsAppsHere else { return }
        ownAhead = makeOwnDesktop()
        ownAhead?.enter(ahead: true)
    }

    func enterAfterSetUp() {
        guard startQuietly else { return }
        startQuietly = false
        prepareBrowserOnce()
        guard !options.harness, HostDestination.hostsAppsHere, let windows = marginWindows else { return }
        if windows.own == nil { windows.own = makeOwnDesktop() }
        if !windows.entersAfterAll(setUp: true), windows.mayPlace(), windows.own?.isAtWork != true { windows.fillsDisplay() }
    }
    // Margin was an ordinary window until macOS let it place windows (`MarginWindows.asWindow`), and it's allowed by now: on a Desktop
    // of its own, or over the whole display where it can't have one.
    private func entersWhole() {
        guard let windows = marginWindows, windows.asWindow, windows.own?.isAtWork != true else { return }
        if startQuietly { return enterAfterSetUp() }
        if windows.own == nil { windows.own = makeOwnDesktop() }
        if !windows.entersAfterAll(setUp: true) { windows.fillsDisplay() }
    }

    // `normal`: for what goes into no private window (a link, a quick window's page).
    // `spaces`: the windows of the Margin before this one, back (ReopenNote.swift).
    func showMarginWindow(normal: Bool = false, spaces: [String] = []) {
        asksDesktop()
        let windows = makeMarginWindows()
        tellMenuKeys()
        windows.installMenu()
        if spaces.isEmpty { windows.reopen(normal: normal) } else { windows.reopen(spaces) }
    }
    var spacesOpen: [String] { marginWindows?.spacesOpen { [library] in library.space(ofWindow: $0) } ?? [] }
}
