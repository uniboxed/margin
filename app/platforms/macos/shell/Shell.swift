// Margin.app's shell as a whole: what AppDelegate starts and stops. Margin is the app (docs/MARGIN-APP.md): it owns
// the person's spaces (the library: Library.swift, ShellLibrary.swift), draws its UI in its own window
// (MarginWindow.swift, ShellHosted.swift) and hosts Safari's windows and any other app in that window's page area
// (the host engine: HostEngine.swift, ShellHost.swift; the two joined by HostedSession.swift, ShellHostedGlue.swift).
// Nothing is drawn over the person's own browser windows (decided 2026-11-16: hosted only).
//
//  - The links to Margin's extension copies (ExtensionLink.swift, one per browser profile) stay up as the tabs'
//    drivers: each copy's state is mirrored (by margin-core: StateMirror.swift), its theme
//    package and its shortcuts heard; its pushes go to the session as they came (their JSON's text: the core routes
//    them, core/session/route.rs): the loading bar's, the preview card's (HostedPeek.swift), the UI's to the Margin
//    window they belong in (the mini player's `media`, `toast`).
//  - Each read (`track`): Margin's keys held while Margin or an app it hosts is in front (Shortcuts.swift
//    ShortcutSet.hostedActive), the host polled, Safari's restored windows swept; again every `restPoll` while
//    something is hosted or a copy is linked.

import AppKit
import MarginCore

final class Shell: ExtensionLinkDelegate {
    struct Options {
        var harness = false
        var root: URL? // the UI page's folder (dist/app); default: the app's Resources/app
        var restPoll: TimeInterval = 0.25 // the host's poll while something is hosted or a copy is linked
        // The lasting data's folder (margin-core's store, DataSets.swift). Default: ~/Library/Application Support/Margin/data,
        // or a new temporary folder for a harness (a test never touches the real one).
        var dataRoot: URL?
        // Seconds since 1970, the clock the extension's focusedAt and createdAt use (tests set it).
        var clock: () -> Double = { Date().timeIntervalSince1970 }
        // Safari's data folder, for its profiles' names (SafariProfiles.swift); nil: not read (the harness, the tests).
        var safariData: URL?
        var safariWatch = SafariProfileWatcher.Options()
        // macOS's private calls (PrivateCalls.swift): the system's only in forApp(); nil (every test, the harness):
        // none, and the host stays off.
        var privateResolver: PrivateResolver?
        var privateCallsDefaults: UserDefaults? // where the macOS build last checked is kept; nil: not kept
        // The browser Margin was last linked with (its id), and each link's told.
        var lastBrowser: () -> String = { "safari" }
        var sawBrowser: ((String) -> Void)?
        // DEV-HOOK: the dev-only test hook (DevHooks.swift, removed before production): whether
        // MarginDevHooks is YES, read at each notification. Nil (every test, the harness): not listened for.
        var devHooksOn: (() -> Bool)?
        // Safari's menus through Accessibility (SafariAX.swift: a profile's new window, its View › Tab Layout): only the app (forApp).
        var safariAX = false
        // Safari's View › Tab Layout (ShellSafariSidebar.swift; the tests: a stand-in; nil: SafariAX's when on).
        var sidebarMenu: SidebarMenu?
        var appCatalog = AppCatalogWatcher.Options() // where apps are read from, the icons' cache (a test: its own folders)
        // A harness's stand-in for the system the host engine runs on (never the real one: ShellHost.swift makes that
        // from the private calls' check). Given, the engine is made at once on it, with no marker.
        var hostSystem: HostSystem?
        // The theme store to use (a test's local one, tools/app-tests/e2e-store.swift); nil: the process's environment's
        // (MARGIN_THEME_STORE_URL and _KEY), else the one Margin is built with (margin-core's data::theme_store STORE).
        var themeStore: (base: String, key: String)?
        var hostOptions: HostEngine.Options?
        var hostedOptions: HostedSession.Options?
        // Whether ⌘Q asks first (Margin's own prompt: ShellQuit.swift) and its "Always quit" (MarginAskBeforeQuit in
        // the app's defaults, forApp; a test keeps its own), and Margin's quit itself (the app's terminate, which
        // comes back to stop(); a test's: its own).
        var asksBeforeQuit: () -> Bool = { true }
        var setAskBeforeQuit: (Bool) -> Void = { _ in }
        var quit: () -> Void = {}
    }

    final class Link {
        let connection: LinkConnection
        var mirror: StateMirror { connection.mirror } // (the core's, kept per link: a gap's resync is the core's too)
        var theme: String? // the theme package's JSON, from a copy before 0.2.1 (docs/PROTOCOL.md `theme`)
        var themeId: String?
        init(_ connection: LinkConnection) { self.connection = connection }
    }

    let link: SocketLink
    // The profiles' sets the copies kept before their sync went (DataSets.swift, read only: the import and the seed).
    let data: DataSets
    // The app's own spaces, pins, folders and items (ShellLibrary.swift: margin-core's library object).
    let library: Library
    let bringing = Bring()
    let stepCard = StepCard()
    var startQuietly = false
    var firstStartEnabled = false
    var startObserver: Int?
    var trial = false
    // The pictures its spaces' backgrounds name (BackgroundStore.swift, M2.9 step 7), beside the library.
    let backgrounds: BackgroundStore
    let apps: AppWatch
    let shortcuts: AppShortcuts
    private(set) var options: Options
    // Margin's windows' page (ShellHosted.swift), its JavaScript JIT as Settings › Tabs says at this start (OverlayJIT;
    // a test's as the app's default, nothing kept of a failure).
    lazy var pages: OverlayPages = {
        let failedOn = options.harness ? nil : UserDefaults.standard.string(forKey: OverlayJIT.failedKey)
        let pages = OverlayPages(root: options.root ?? OverlayPages.appRoot, backgrounds: backgrounds,
                                 jit: OverlayJIT.want(library.settings(), failedOn: failedOn, build: OverlayJIT.build))
        if options.harness { pages.markFailed = { _ in } }
        return pages
    }()
    var paneActivator: PaneActivator? // the window server's records (HostSystem's), for the press tap
    var marginWindows: MarginWindows? // made the first time one is opened
    var ownAhead: OwnDesktop? // its own Desktop, asked for before they're made (ShellHosted.swift `asksDesktop`)
    var hostedSettings: DataSetWindowSource? // the settings Margin's windows draw and change (ShellHostedGlue makeHostedSource)
    var appIconShown = AppIcon.own // Margin's icon in the Dock now (AppIcon.swift)
    var cardFixes: CardFixes? // what macOS has in the way of a page, from its card (CardFixes.swift)
    var browserStages = [String: String]()
    var browserSetupBegun = Set<String>()
    var browserFolders = Set<String>() // whose folder was opened to drag over, in this run
    var browserWaiting: String?
    var browserMove: JSONObject?
    var openingSettings = [String: (token: UUID, profile: String?)]()
    var checkingBrowsers = [String: UUID]()
    var browserIcons = [String: String]()
    var safariExtensionOn: Bool? // Margin's extension in Safari, as macOS last said it (nil: not known)
    var privateAccess: [String: Bool] = [:] // whether Margin is let into each browser's private windows, as its copies said it to the core
    var browserQuits: NSObjectProtocol? // (ShellBrowsers.swift `watchBrowsersQuit`)
    // (A harness's: its page folder's, when it gives one (dist/app has every built-in's package); none otherwise.)
    lazy var builtinThemes = BuiltinThemes(root: options.harness ? options.root : OverlayPages.appRoot)

    private(set) var links: [String: Link] = [:]
    // Safari's menus through Accessibility (a profile's new window, the sidebar item).
    let safariAX = SafariAX()
    var pollTimer: Timer?
    private var trackSoon = false
    private(set) var stopped = false

    // ---- profiles (ShellProfiles.swift) ----
    var browserProfiles: [String: BrowserProfiles] = [:]
    var safariNames: SafariProfileWatcher? // Safari's profile names (ShellProfiles.swift startSafariNames)
    var profilesQueued = false

    // ---- installed apps (ShellApps.swift) ----
    var appCatalog: AppCatalogWatcher?
    var appsJSON: String? // the list last read, as Margin's windows get it
    /// An app picked in the palette, by its bundle id: the session opens it in the page area.
    var openApp: ((String) -> Void)?
    /// A link another app opened, with Margin the default browser (docs/LINK-ROUTING.md): the session opens it
    /// (margin-core session/links.rs). The links that come before the session (one that started Margin) wait for it.
    /// With where the person was (`front`: margin, elsewhere, or empty: not said) and the display area they're on, and
    /// what to do with the core's answer (its way: `quick` leaves Margin's window as it is).
    var openLink: ((String, LinkFacts, @escaping @MainActor (String, CGRect?, String?) -> Void) -> Void)? { didSet { takeLinks() } }
    struct LinkFacts { var front = ""; var area: CGRect? }
    private var linksWaiting: [(String, LinkFacts, @MainActor (String, CGRect?, String?) -> Void)] = []
    func openLinks(_ urls: [String], facts: LinkFacts = LinkFacts(), then: @escaping @MainActor (String, CGRect?, String?) -> Void = { _, _, _ in }) {
        linksWaiting.append(contentsOf: urls.prefix(20).map { ($0, facts, then) })
        takeLinks()
    }
    private func takeLinks() {
        guard let openLink, !linksWaiting.isEmpty else { return }
        let links = linksWaiting
        linksWaiting = []
        for (url, facts, then) in links { openLink(url, facts, then) }
    }
    /// Whether a link could open somewhere but Margin's window now: a session to ask (the quick window is the core's
    /// to decide), its links not waiting for one.
    var linksDecided: Bool { openLink != nil }
    /// Where the person was as a link came (LinkFront.swift), watched from the start.
    let linkFront = LinkFront()
    var quickFrom: [String: pid_t] = [:] // the app each small window's link came from

    // ---- private calls (PrivateCalls.swift) ----
    var privateCalls = PrivateCalls.Availability.off // what the launch check found
    var skyLight: SkyLight? // the functions it passed, behind their wrappers; nil until checked
    var freezer: Freezer? // the freeze (RealFreezer, from what the launch check passed): the host's first full screen
    // The host (HostEngine.swift, ShellHost.swift): made at launch once its calls passed.
    var host: HostEngine?
    var hostQuitting = false
    // The library's items shown by the host in Margin's window (HostedSession.swift, ShellHostedGlue.swift).
    var hosted: HostedSession?
    var searchRecord: SearchEngineRecord? // (macOS's web search record followed, for the palette: SearchEngineRecord.swift)
    var browserPrepared = false // (the default browser made ready once per launch: prepareBrowserOnce)
    var privateKeys = false // the keys held are the ones for a browser's private window (ShellHostedGlue.swift `privateFront`)
    var hostedKeysRun: [String] = [] // Margin's keys run while hosting, newest last (the tests read it)
    // Margin's own updates (updates/ShellUpdates.swift), from its start on. (A copy may have linked before.)
    var ownUpdates: ShellUpdates? {
        didSet {
            hostedSettings?.updates = ownUpdates
            for link in links.values { ownUpdates?.updates.met(link.connection.hello.browser, needs: link.connection.hello.needsApp) }
            for browser in newerCopies { ownUpdates?.updates.met(browser, newer: true) }
        }
    }
    // What went wrong in Margin, for the people who make it, if the person says so (ErrorReports.swift; nil: this copy tells nobody).
    var errors: ErrorReports? { didSet { hostedSettings?.errors = errors } }
    // The browsers' own updates of the extension (updates/ExtensionTurn.swift).
    lazy var extensionTurn: ExtensionTurn = {
        var its = ExtensionTurn.Options()
        its.unseen = { [weak self] in self?.apps.unseen == true }
        return ExtensionTurn(options: its)
    }()
    private func asks(_ connection: LinkConnection) -> ExtensionTurn.Ask {
        { [weak connection] in (try? await connection?.request(type: $0, payload: [:], windowId: nil))?["result"] }
    }
    private var newerCopies: Set<String> = [] // the browsers whose copy speaks a newer link than this app's
    var quitPrompt: QuitPrompt? // Margin's quit prompt, while it's up (ShellQuit.swift)
    var quitChoices: [QuitChoice] = [] // how each prompt was taken down, the last few (the tests read them)
    var quickOpenHeld = false // ⌘O pressed in a quick window, ⌘ not let go yet (ShellHosted.swift `quickOpenKey`)
    var quitsAsked = 0 // Margin's quit asked of the app (Options.quit) by the prompt's Quit or Always quit (the tests read it)
    var quitPlan: QuitPlan? // the apps as the prompt's Quit or Always quit left them (ShellQuit.swift); nil: as the setting says
    var devHooks: DevHooks? // DEV-HOOK: the dev-only test hook (DevHooks.swift), only with Options.devHooksOn
    // ---- user themes (ShellThemes.swift) ----
    lazy var userThemes = UserThemes(harness: options.harness, themeStore: options.themeStore ?? ThemeStoreClient.environmentStore)
    // ---- the Brief's AI (ShellBrief.swift): in a test, its settings in a folder of its own, no prompt shown, no keychain ----
    var asking: ShellAsk?
    lazy var briefSettings: BriefSettings = options.harness
        ? BriefSettings(ai: BriefAI(root: FileManager.default.temporaryDirectory.appendingPathComponent("margin-brief-\(UUID().uuidString)", isDirectory: true)),
                        prompt: { _, _, _, _, _, then in then(nil) }, keys: ({ _ in false }, { _, _ in false }, { _ in false }), onDevice: { false })
        : BriefSettings()

    init(link: SocketLink, apps: AppWatch, hotKeys: HotKeyRegistrar, options: Options = Options()) {
        self.link = link
        self.apps = apps
        self.shortcuts = AppShortcuts(registrar: hotKeys)
        self.options = options
        let dataRoot = options.dataRoot
            ?? (options.harness ? FileManager.default.temporaryDirectory.appendingPathComponent("margin-harness-\(UUID().uuidString)", isDirectory: true) : DataSets.appRoot)
        data = DataSets(root: dataRoot)
        StartTrace.mark("its data sets opened")
        library = Shell.openLibrary(dataRoot: dataRoot, data: data, harness: options.harness)
        StartTrace.mark("its library opened")
        backgrounds = Shell.openBackgrounds(dataRoot: dataRoot, library: library)
        StartTrace.mark("its backgrounds opened")
        link.delegate = self
        link.onNewer = { [weak self] browser in
            self?.newerCopies.insert(browser)
            self?.ownUpdates?.updates.met(browser, newer: true)
        }
        if let system = options.hostSystem { host = HostEngine(system: system, marker: nil, options: options.hostOptions ?? HostEngine.Options()) }
        apps.onChange = { [weak self] why in
            if why == "will sleep" || why == "will power off" { self?.library.flush() }
            self?.soon()
        }
        shortcuts.onCommand = { [weak self] command, isRepeat in self?.run(command, isRepeat: isRepeat) }
        shortcuts.onQuit = { [weak self] _ in self?.quitKey() }
        shortcuts.onAppKey = { [weak self] key in self?.runAppKey(key) }
        shortcuts.onQuickOpen = { [weak self] in self?.quickOpenKey() }
        if !options.harness {
            KeyboardLetters.follow { [weak self] in
                self?.shortcuts.setLetters($0)
                if self?.shortcuts.isActive == true { self?.updateHostedKeys() } // (`KeyboardLetters.whileTyping`)
            }
        }
        StartTrace.mark("its shell made")
    }

    // The app's own: the window server and NSWorkspace, Carbon's hot keys. `showsWindow`: this start opens Margin's window, as
    // far as is known by now: its page is asked for as soon as its settings are read, before anything else is made.
    static func forApp(showsWindow: Bool = false) -> Shell {
        StartTrace.mark("its shell's options")
        var options = Options()
        options.safariData = SafariProfiles.safariFolder
        options.privateResolver = PublicOnly.standIns
        options.privateCallsDefaults = .standard
        StartTrace.mark("its shell being made")
        Diagnostics.note("Margin's own window, the library, installed apps in the palette, the host engine")
        options.lastBrowser = { UserDefaults.standard.string(forKey: "MarginLastBrowser") ?? "safari" }
        options.sawBrowser = { browser in
            if UserDefaults.standard.string(forKey: "MarginLastBrowser") != browser { UserDefaults.standard.set(browser, forKey: "MarginLastBrowser") }
        }
        options.devHooksOn = { DevHooks.appDefault() } // DEV-HOOK
        options.asksBeforeQuit = { UserDefaults.standard.object(forKey: Shell.askBeforeQuitKey) as? Bool ?? true }
        options.setAskBeforeQuit = { UserDefaults.standard.set($0, forKey: Shell.askBeforeQuitKey) }
        options.quit = { Shell.requestTermination() }
        options.safariAX = true
        var hosted = HostedSession.Options()
        hosted.readyAhead = true
        options.hostedOptions = hosted
        // No check, even an unprompted one, before the library says whether the person is new.
        SafariAX.deferCheck(true)
        var trial = false
        #if DEBUG
        if UserDefaults.standard.bool(forKey: "MarginFirstStartTrial") {
            trial = true
            options.dataRoot = FileManager.default.temporaryDirectory.appendingPathComponent("Margin-Trial-" + UUID().uuidString)
            options.safariData = nil
            options.sawBrowser = nil
            options.setAskBeforeQuit = { _ in }
        }
        #endif
        // Chrome's and Edge's copies find the app through its connector (RelayLink.swift): their host files, then its socket.
        let link = SocketLink()
        if !trial {
            link.relay = RelayHub()
            Connector.installHostFiles()
            if !options.harness && !PrivateCalls.inTests { _ = ExtensionFolder.current }
            StartTrace.mark("Chrome's and Edge's host files checked")
        }
        let shell = Shell(link: link, apps: WorkspaceApps(), hotKeys: CarbonHotKeys(), options: options)
        shell.trial = trial
        shell.firstStartEnabled = UserDefaults.standard.object(forKey: "MarginFirstStart") as? Bool != false
        if showsWindow { shell.pages.loadsAhead(size: MarginWindowController.centred().size) }
        return shell
    }

    // At launch, before start() (AppDelegate.startShell): which private calls are there. With no resolver nothing is
    // checked, and the freeze and the host stay off.
    func checkPrivateCalls() {
        guard let resolver = options.privateResolver else { return }
        if let line = (resolver as? StandIns)?.line { Diagnostics.warn(line) }
        privateCalls = PrivateCalls.check(resolver: resolver, defaults: options.privateCallsDefaults)
        let sky = SkyLight(resolver: resolver, availability: privateCalls)
        skyLight = sky
        if privateCalls.freeze { freezer = RealFreezer(skyLight: sky) }
        guard privateCalls.spaces else { return }
        let spaces = SkyLightSpaces(sky: sky, availability: privateCalls)
        startHost(resolver: resolver, sky: sky, spaces: spaces)
    }

    func start() {
        stopped = false
        if !options.harness { SafariDispatch.lastMarker = hostMarkerURL }
        if !trial { link.start() }
        if !options.harness && !trial {
            hearsSafariSetup()
            briefSettings.readCalendar = { await BriefCalendar.upcoming() }
            briefSettings.activity.start(file: BriefAI.root.appendingPathComponent("brief/memory/activity.json"),
                                         spaces: Set(library.spaces().map(\.id)))
            briefSettings.activity.onExpiration = { [weak self] in
                if let self { self.briefSettings.morning.publish(self) }
            }
            briefSettings.morning.start(self, defaults: .standard)
        }
        if !options.harness { Task.detached(priority: .utility) { BringFiles.sweep() } }
        startSafariNames()
        appsStart()
        let pages = options.root ?? OverlayPages.appRoot
        // The library stays on the main thread. Nothing waits for the file to be read.
        let ready: @MainActor @Sendable () -> Void = { [weak self] in _ = self?.library.startChanges() }
        DispatchQueue.global(qos: .utility).async {
            if Self.handFacts(from: pages) { DispatchQueue.main.async(execute: ready) }
        }
        // DEV-HOOK: heard only while MarginDevHooks is YES.
        if let on = options.devHooksOn, devHooks == nil {
            devHooks = DevHooks(world: self, isOn: on)
            devHooks?.listen()
        }
    }

    // What Margin knows about itself, beside its page (scripts/facts.ts), to the core: nothing at the start waits for it.
    nonisolated static func handFacts(from pages: URL) -> Bool {
        guard let file = try? Data(contentsOf: pages.appendingPathComponent("facts.json")) else { return false }
        return file.withUnsafeBytes { margin_facts_set($0.bindMemory(to: UInt8.self).baseAddress, $0.count) }
    }

    // Quitting: every hosted app given back first, while the copies' links are still up (Safari windows Margin made
    // are closed by them), then the rest.
    func stop(then: @escaping () -> Void) {
        asking?.stop("quit")
        if let host, host.needsQuitCleanup, !hostQuitting { return stopHost { [weak self] in self?.stop(then: then) } }
        stopped = true
        briefSettings.morning.stop()
        briefSettings.activity.stop()
        pollTimer?.invalidate()
        shortcuts.set(active: false)
        shortcuts.setQuitGuard(active: false)
        shortcuts.setAppKeyGuard(active: false)
        dismissQuitPrompt()
        apps.stop()
        library.flush()
        safariNames?.stop()
        devHooks?.stop() // DEV-HOOK
        devHooks = nil // DEV-HOOK
        appsStop()
        let retiring = closingSpaces()
        marginWindows?.closeAll()
        let until = ProcessInfo.processInfo.systemUptime + 1
        link.stop(why: "Margin.app quit") {
            guard !retiring.isEmpty, let sky = self.skyLight else { return then() }
            Self.finishClosing(retiring, until: until, read: {
                sky.managedDisplaySpaces().flatMap(DisplaySpaces.parse)
            }, then: then)
        }
    }

    // Closing an inactive full-screen base and exiting in the same run-loop
    // turn can leave its system placeholder behind. Observe only the Spaces
    // of our own base windows. Never switch, destroy or reclaim a Space here.
    private func closingSpaces() -> Set<UInt64> {
        guard !options.harness, let sky = skyLight, let windows = marginWindows,
              HostDestination.hostsAppsHere
        else { return [] }
        let numbers = windows.controllers.compactMap { c -> UInt32? in
            guard c.isFullScreen, c.window.windowNumber > 0 else { return nil }
            return UInt32(exactly: c.window.windowNumber)
        }
        guard !numbers.isEmpty, let membership = sky.spaces(forWindows: numbers),
              let rows = sky.managedDisplaySpaces().flatMap(DisplaySpaces.parse) else { return [] }
        return Set(membership).intersection(rows.flatMap(\.fullScreen))
    }

    static func finishClosing(_ spaces: Set<UInt64>, until deadline: TimeInterval,
                              read: @escaping () -> [DisplaySpaces]?, then: @escaping () -> Void) {
        guard !spaces.isEmpty, let rows = read(), rows.contains(where: { !spaces.isDisjoint(with: $0.fullScreen) })
        else { return then() }
        guard ProcessInfo.processInfo.systemUptime < deadline else {
            Diagnostics.note("Margin quit before its full-screen Space finished closing")
            return then()
        }
        // AppKit can be in its modal termination loop, where timers do not run.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
            finishClosing(spaces, until: deadline, read: read, then: then)
        }
    }

    // ---- links ----

    // A Chrome or Edge copy's hello names its browser process as its connector told it. Trusted (decided 2026-11-09:
    // never refused), but one no connector has named since the app started is logged: a copy linking with a link
    // kept from before, a connector that knew no process, or a hello not as its relay said. The same in margin-core
    // (app/shared/core/src/link_hub.rs unheard_pid), word for word.
    nonisolated static func unheardPid(_ key: String, _ hello: LinkMessage.Hello, heard: (pid_t) -> Bool) -> String? {
        guard Browsers.named(hello.browser)?.connector == true, let pid = hello.pid, pid > 0, pid <= Int(Int32.max), !heard(pid_t(pid)) else { return nil }
        return "\(key): its hello says browser process \(pid), which no connector has named: trusted, as on the Mac"
    }

    func linkUp(_ connection: LinkConnection) {
        let entry = Link(connection)
        if let hub = link.relay, let warning = Self.unheardPid(connection.key, connection.hello, heard: hub.heardPid) { Diagnostics.warn(warning) }
        links[connection.key] = entry
        options.sawBrowser?(connection.hello.browser)
        newerCopies.remove(connection.hello.browser)
        ownUpdates?.updates.met(connection.hello.browser, needs: connection.hello.needsApp)
        answeredCheck(connection.hello.browser)
        showSettingsWhenReady(connection.hello.browser)
        if !options.harness && !trial {
            let hello = connection.hello
            if let build = hello.build, let current = ExtensionFolder.current, build < current.build {
                Task {
                    _ = try? await connection.request(type: "hostUpgrade", payload: ["build": current.build], windowId: nil) { request in
                        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak pending = connection] in _ = pending?.cancel(request) }
                    }
                }
            }
            if let b = Browsers.named(hello.browser), b.connector { extensionTurn.linked(connection.key, ext: hello.ext, fromStore: b.store != nil && hello.build == nil, ask: asks(connection)) }
            UserDefaults.standard.set(true, forKey: "setup.linked." + hello.browser)
            // (Only the copy in Margin's folder has a build.)
            if Browsers.named(hello.browser)?.store != nil { UserDefaults.standard.set(hello.build == nil ? "store" : "folder", forKey: "setup.from." + hello.browser) }
            if hello.browser == GeckoSetup.id { UserDefaults.standard.set(GeckoSetup.bundle, forKey: GeckoSetup.editionKey) }
            if browserStages[hello.browser] == "silent" || browserStages[hello.browser] == "waiting" { browserStages[hello.browser] = nil }
            if let folder = profilesOf(hello.browser).info[hello.profile]?.browserId, !folder.isEmpty {
                library.bring("linked", ["browser": hello.browser, "profile": hello.profile, "folder": folder])
            }
        }
        apps.start()
        if connection.hello.browser == "safari" { safariCopyLinked() }
        // (Every browser's: the core imports a copy's stored set once, at its first link-up since: copy_set.rs.)
        hosted?.linkChanged(profile: connection.hello.profile, browser: connection.hello.browser, privateAccess: connection.hello.privateAccess)
        if connection.hello.browser == "safari" { cardFixes?.linked(connection.hello.profile) }
        if Browsers.named(connection.hello.browser)?.connector == true { hostedSettings?.readBrowserSetup() } // (Settings › Browser's "linked")
        profilesSoon()
        soon()
    }

    func linkReceived(_ connection: LinkConnection, _ message: LinkMessage) {
        guard let entry = links[connection.key], entry.connection === connection else { return }
        switch message {
        case .state(let state):
            // (Applied by the core as it was read; a number missed was logged and the state asked for again there.)
            guard state.outcome == .applied else { return }
            if state.kind == .snapshot { profilesSoon(); themesTellCopy(entry) }
            if state.kind == .delta, state.keys.contains("spaces") { profilesSoon() }
            // (The hosted items' sound comes as the copy's own `hostSound` push, core/session/route.rs `item_sound`: never
            // read from its state's `openTabs`, which a copy no longer keeps.)
            tellDrawn(entry)
            soon()
        case .theme(let epoch, let theme):
            // (Its pieces put together by the core, this link's epoch's only: link_hub.rs.)
            guard epoch == connection.epoch else { return }
            switch theme {
            case .complete(let id, let data):
                guard let object = (try? JSONSerialization.jsonObject(with: data)) as? JSONObject, object["id"] as? String == id,
                      object["manifest"] is String, object["html"] is String, object["css"] is String, let text = String(data: data, encoding: .utf8) else {
                    return Diagnostics.warn("\(connection.key): the theme \(id) isn't a theme package: left")
                }
                entry.theme = text
                entry.themeId = id
                Diagnostics.note("\(connection.key): theme \(id) here (\(data.count) bytes)")
            case .refused:
                break // (said by the core: "KEY: a theme refused: WHY")
            }
        case .push(_, let windowId, let push):
            // As it came (its JSON's text), to the session, which routes it (core/session/route.rs): a Safari copy's tabs
            // loading in the window Margin hosts for its profile (the loading bar); the preview card's (a page's click,
            // answered at once, the copy giving up on one, the card's page, Esc and ⌘↩ in it: the session's own, never
            // passed to a page as they come); what its UI shows for that window (UIPush's types, checked and cut there)
            // to the Margin window it belongs in; any other: not the page's.
            if push.type == "extensionUpdate" {
                if !options.harness, let version = push["version"] as? String { extensionTurn.waits(connection.key, version, ask: asks(connection)) }
                return
            }
            if push.type == "quickKey", push["key"] as? String == "expand" { windowForQuick() }
            hosted?.copyMessage(browser: connection.hello.browser, profile: connection.hello.profile, windowId: windowId, text: push.text)
        case .keys:
            // (A copy's own shortcuts: not what Margin holds. Margin's keys are its own settings', the ones its Settings
            // page edits: ShellHostedGlue.swift `hostedKeyBindings`. The extension still sends them, for Windows' overlay
            // shell, where the copy's settings are Margin's.)
            break
        default:
            break
        }
    }

    func linkDown(_ connection: LinkConnection, _ why: String) {
        guard links[connection.key]?.connection === connection else { return }
        links[connection.key] = nil
        extensionTurn.down(connection.key)
        // (Every browser's: what a copy said of its private pages is known no more.)
        hosted?.linkChanged(profile: connection.hello.profile)
        if connection.hello.browser != "safari" { hostedSettings?.readBrowserSetup() }
        profilesSoon()
        soon()
    }

    // ---- the reads ----

    // A read on the next turn of the run loop (several reasons at once: one read).
    func soon() {
        guard !trackSoon, !stopped else { return }
        trackSoon = true
        DispatchQueue.main.async { MainActor.assumeIsolated {
            self.trackSoon = false
            self.track()
        } }
    }

    // Which of a copy's windows Margin draws (`drawn`, background/link.ts): true only for the Safari windows the session
    // hosts for that profile (every role's: its main window, its card, a split's panes), false for every other, the
    // person's own (hosted only, 2026-11-16: their ⌘T and keys stay the browser's, the copy's new-tab page; a linked
    // copy takes a window it wasn't told of as drawn). Sent on change: the core's (session/route.rs `drawn`, what each
    // window was told kept per connection by the link's object).
    func tellDrawn(_ entry: Link) {
        guard entry.connection.isUp, entry.mirror.hasState else { return }
        let hello = entry.connection.hello
        let hostedIds = hosted?.drawnWindows(browser: hello.browser, profile: hello.profile) ?? []
        entry.connection.drawn(hosted: hostedIds, windows: windows(of: entry.connection.key).map { Int64($0.id) })
    }

    // Nobody there to see it (the screen locked, its displays asleep, the Mac kept awake by something else): seldom, never
    // not at all, as a look also lets go of what ended. (Unlocked or awake again is an event: looked at once.)
    static func nextLook(_ after: Double?, unseen: Bool) -> Double? { after.map { unseen ? max($0, 30) : $0 } }

    // One read: Margin's keys, the host's poll, Safari's restored windows; the next one while the host has something
    // or a copy is linked.
    func track() {
        pollTimer?.invalidate()
        pollTimer = nil
        guard !stopped else { return }
        updateHostedKeys()
        host?.poll()
        hosted?.sweepRestoredSafariWindows()
        for entry in links.values { tellDrawn(entry) }
        // (When to look again: the hosting core's schedule (schedule.rs): fast just after activity, every 0.25 s while
        // something is unconfirmed, every 1.5 s at rest with apps hosted, every 2 s with only copies linked, never with
        // nothing. Events (an app activated, a Space changed, a notification of a hosted app's, an engine event) look at
        // once. It was every 0.25 s whenever anything was hosted: 3.4% of a CPU at rest with three, 2026-11-18.)
        let after: Double?
        if let host {
            after = host.nextPoll(links: !links.isEmpty)
        } else {
            after = links.isEmpty ? nil : options.restPoll
        }
        guard let after = Self.nextLook(after, unseen: apps.unseen) else { return }
        let timer = Timer(timeInterval: options.harness ? min(after, options.restPoll) : after, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated { self?.track() }
        }
        timer.tolerance = after * 0.1 // (coalesced with the system's other timers: fewer wakeups)
        RunLoop.main.add(timer, forMode: .common)
        pollTimer = timer
    }

    // `isRepeat`: a held key's repeat (AppShortcuts), not a press.
    func run(_ command: AppCommand, isRepeat: Bool = false) { runHosted(command, isRepeat: isRepeat) }
}
