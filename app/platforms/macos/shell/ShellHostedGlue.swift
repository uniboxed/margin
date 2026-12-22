// The hosted parts joined in the shell (HostedSession.swift; docs/MARGIN-APP.md).
//
// - Margin's windows draw the library (LibraryWindowSource), with a profile's settings and site icons
//   (DataSetWindowSource: Margin's own, in the library's set).
// - The library's requests go to the session (its sink, in the core), which drives the host engine and the Safari copies' tabs; the engine's
//   Safari window requests are the copies' (`newWindow`, `setWindowState`, `closeWindow`, after their link); its events tell the session
//   what went outside Margin; a palette pick (`openApp`) is the session's.
// - The copies stay linked as the tabs' drivers; the shell's read (Shell.track) polls the host.
// - The first run with nothing in the library (no profile's set to import): one space made, Personal, and shown in
//   the UI's own space editor as the window's page is drawn, for the person to name (the minimal first-run step;
//   the UI has no create-spaces flow of its own).

import AppKit

// The shell's links, as the session asks the Safari copies.
final class ShellHostedLinks: HostedLinks {
    weak var shell: Shell?
    init(shell: Shell) { self.shell = shell }

    func safariProfiles() -> [String] {
        guard let shell else { return [] }
        return shell.links.values.filter { $0.connection.isUp && $0.connection.hello.browser == "safari" }.map(\.connection.hello.profile).sorted()
    }
    func browserProfiles(_ browser: String) -> [String] {
        guard let shell else { return [] }
        return Set(shell.links.values.filter { $0.connection.isUp && $0.connection.hello.browser == browser }.map(\.connection.hello.profile)).sorted()
    }
    // A profile's link (its key `<browser>:<profile>`): Safari's as before, else Chrome's or Edge's copy of that id (a
    // copy's own id, never shared between browsers), a live one first.
    private func entry(_ profile: String) -> Shell.Link? {
        guard let shell else { return nil }
        if let e = shell.links["safari:\(profile)"] { return e }
        let others = shell.links.filter { !$0.key.hasPrefix("safari:") && $0.value.connection.hello.profile == profile }.map(\.value)
        return others.first { $0.connection.isUp } ?? others.first
    }

    func openProfileWindow(_ profile: String, pressed: @escaping @MainActor (Bool) -> Void) -> Bool { shell?.openProfileWindow("safari:\(profile)", pressed: pressed) ?? false }
    func windowIds(of profile: String) -> [Int] { shell?.windows(of: "safari:\(profile)").map(\.id) ?? [] }
    // Every window the copy lists now (the session takes them at its link's first look: then, in a Safari Margin started,
    // each is one Safari restored, Margin's own and its woken ones aside). Not by `createdAt`: a copy may hear Safari's
    // restored windows created as it starts (the sweep never ran on the real Mac, 2026-11-18, with two restored).
    func restoredWindowIds(of profile: String) -> [Int]? {
        guard let entry = entry(profile), entry.connection.isUp, entry.mirror.hasState else { return nil }
        return ExtWindow.parse(entry.mirror.windows).map(\.id)
    }
    // What a profile's copy lists of its windows now, with their places (HostEngine `safariCopyWindows`); nil while it
    // isn't linked or hasn't said its windows yet.
    func copyWindows(of profile: String) -> [(id: Int, bounds: CGRect)]? {
        guard let entry = entry(profile), entry.connection.isUp, entry.mirror.hasState else { return nil }
        return ExtWindow.parse(entry.mirror.windows).compactMap { w in w.bounds.map { (w.id, $0) } }
    }
    func linkEpoch(of profile: String) -> String? {
        guard let entry = entry(profile), entry.connection.isUp else { return nil }
        return entry.connection.hello.epoch
    }

    func request(profile: String, _ type: String, _ payload: JSONObject) async -> (result: JSONObject?, error: String?) {
        await request(profile: profile, type, payload, asked: nil)
    }

    // The session's asks under way, by their command's id: the link and the request's id there (what `cancel` takes).
    private var asking: [UInt64: (connection: LinkConnection, id: Int)] = [:]

    func request(profile: String, _ type: String, _ payload: JSONObject, asked: UInt64?) async -> (result: JSONObject?, error: String?) {
        guard let entry = entry(profile), entry.connection.isUp else { return (nil, "not linked") }
        let connection = entry.connection
        var payload = payload
        // Cards and split panes must also start as ordinary windows. A window
        // born in native full screen cannot follow a process assignment.
        if type == "newWindow", shell?.host != nil {
            payload["fullscreen"] = false
        }
        defer { if let asked { asking[asked] = nil } }
        do {
            let reply = try await connection.request(type: type, payload: payload, windowId: nil, asked: { [weak self] id in
                if let asked { self?.asking[asked] = (connection, id) }
            })
            guard reply["ok"] as? Bool == true else { return (nil, Diagnostics.scrub(reply["error"] as? String ?? "refused", max: 160)) }
            return (reply["result"] as? JSONObject ?? [:], nil)
        } catch {
            return (nil, "\(error)")
        }
    }

    func cancel(profile: String, asked: UInt64) {
        guard let (connection, id) = asking.removeValue(forKey: asked) else { return }
        connection.cancel(id)
    }

    func slow(of profile: String) -> Double? {
        entry(profile)?.connection.slow
    }
}

// No engine (its private calls didn't pass): every show fails, said once by the session's log.
final class NoHostEngine: HostedEngine {
    func open(app target: HostTarget, in placement: HostPlacement, marginWindow: Int, marginSpace: UInt64, asksFirst: Bool, takeOutside: Bool, wanted: (@MainActor () -> Bool)?) async -> HostResult { .failed(.margin, "the host engine is off (its calls didn't pass their check)") }
    func show(_ id: HostID) async -> HostResult { .failed(.margin, "the host engine is off") }
    func close(_ id: HostID) async {}
    func pageRectChanged(_ placement: HostPlacement) async -> Bool { false }
    func parkShown(why: String) async {}
    var shown: HostID? { nil }
    var hasHosts: Bool { false }
    func isHosted(_ id: HostID) -> Bool { false }
    func mode(of id: HostID) -> HostMode? { nil }
    var shownWindow: Int? { nil }
    func activateShown(at point: CGPoint?) async {}
    func hostingSpace(ofWindow number: Int, allowDesktop: Bool) -> UInt64? { nil }
    func target(ofWindow number: Int) -> HostTarget? { nil }
    func launchedPid(bundleId: String) -> pid_t? { nil }
    func ownFullScreenSpaces(bundleId: String) -> Set<UInt64>? { nil }
    func fullScreenSpacesListed(_ spaces: Set<UInt64>) -> Set<UInt64>? { nil }
    func canCloseRestoredSafari(pid: pid_t) async -> Bool { false }
}

// The engine as the session sees it: the shell's at the time of each call (it may start after the session is made),
// the stand-in that fails every show while there is none.
final class LateHostEngine: HostedEngine {
    let resolve: () -> HostEngine?
    private let none = NoHostEngine()
    init(_ resolve: @escaping () -> HostEngine?) { self.resolve = resolve }
    private var engine: HostedEngine { resolve() ?? none }
    func open(app target: HostTarget, in placement: HostPlacement, marginWindow: Int, marginSpace: UInt64, asksFirst: Bool, takeOutside: Bool, wanted: (@MainActor () -> Bool)?) async -> HostResult {
        await engine.open(app: target, in: placement, marginWindow: marginWindow, marginSpace: marginSpace, asksFirst: asksFirst, takeOutside: takeOutside, wanted: wanted)
    }
    func show(_ id: HostID) async -> HostResult { await engine.show(id) }
    func close(_ id: HostID) async { await engine.close(id) }
    func closeOutOfSight(_ id: HostID) async { await engine.closeOutOfSight(id) }
    func pageRectChanged(_ placement: HostPlacement) async -> Bool { await engine.pageRectChanged(placement) }
    func parkShown(why: String) async { await engine.parkShown(why: why) }
    var shown: HostID? { engine.shown }
    var hasHosts: Bool { engine.hasHosts }
    func isHosted(_ id: HostID) -> Bool { engine.isHosted(id) }
    func mode(of id: HostID) -> HostMode? { engine.mode(of: id) }
    var shownWindow: Int? { engine.shownWindow }
    func activateShown(at point: CGPoint?) async { await engine.activateShown(at: point) }
    func hostingSpace(ofWindow number: Int, allowDesktop: Bool) -> UInt64? {
        engine.hostingSpace(ofWindow: number, allowDesktop: allowDesktop)
    }
    func target(ofWindow number: Int) -> HostTarget? { engine.target(ofWindow: number) }
    func launchedPid(bundleId: String) -> pid_t? { resolve()?.launchedPid(bundleId: bundleId) }
    func start(bundleId: String) async -> HostApp? { await resolve()?.start(bundleId: bundleId) }
    func hideWoken(bundleId: String) { resolve()?.hideWoken(bundleId: bundleId) }
    func stopHidingWoken(bundleId: String) { resolve()?.stopHidingWoken(bundleId: bundleId) }
    func releaseWoken(bundleId: String) { resolve()?.releaseWoken(bundleId: bundleId) }
    func wokenWindows(bundleId: String) -> Int { resolve()?.wokenWindows(bundleId: bundleId) ?? 0 }
    func pressAway(bundleId: String, _ press: () -> Bool) async -> Bool {
        guard let engine = resolve() else { return press() }
        return await engine.pressAway(bundleId: bundleId, press)
    }
    func appRuns(bundleId: String) -> Bool? { resolve()?.appRuns(bundleId: bundleId) }
    func ownFullScreenSpaces(bundleId: String) -> Set<UInt64>? { resolve()?.ownFullScreenSpaces(bundleId: bundleId) }
    func fullScreenSpacesListed(_ spaces: Set<UInt64>) -> Set<UInt64>? { resolve()?.fullScreenSpacesListed(spaces) }
    func canCloseRestoredSafari(pid: pid_t) async -> Bool { await resolve()?.canCloseRestoredSafari(pid: pid) ?? false }
    var quitting: Bool { resolve()?.quitting ?? false }
    func dragging(_ on: Bool) -> Bool { resolve()?.dragging(on) ?? false }
    func follow(_ placement: HostPlacement) { resolve()?.follow(placement) }
    var shownFillsPage: Bool { resolve()?.shownFillsPage ?? false }
    func setLayout(main: HostTarget, mainRect: CGRect?, extras: [HostExtra], focused: HostID?, in placement: HostPlacement, marginWindow: Int, marginSpace: UInt64, wanted: (@MainActor () -> Bool)?) async -> [HostID: HostResult] {
        await engine.setLayout(main: main, mainRect: mainRect, extras: extras, focused: focused, in: placement, marginWindow: marginWindow, marginSpace: marginSpace, wanted: wanted)
    }
    func focus(_ id: HostID) async -> Bool { await resolve()?.focus(id) ?? false }
    func focus(_ id: HostID, fronted: Bool) async -> Bool { await resolve()?.focus(id, fronted: fronted) ?? false }
    func visibleHost(at point: CGPoint) -> HostID? { resolve()?.visibleHost(at: point) }
    func follow(_ placement: HostPlacement, rects: [HostID: CGRect]) { resolve()?.follow(placement, rects: rects) }
    func pageRectChanged(_ placement: HostPlacement, rects: [HostID: CGRect]) async -> Bool { await resolve()?.pageRectChanged(placement, rects: rects) ?? false }
    func minimum(of id: HostID) -> CGSize? { resolve()?.minimum(of: id) }
    func window(of id: HostID) -> Int? { resolve()?.window(of: id) }
    func floor(of id: HostID) -> CGSize? { resolve()?.floor(of: id) }
    // (Every one the protocol's extension answers for a stand-in, forwarded: missed, the real app took the stand-in's
    // answer. 2026-11-21: `showsAlone` true with a split up (an item of main's profile only a tab switch), and
    // `liveFollowers` one window for a divider's drag of two.)
    func showsAlone(_ id: HostID) -> Bool { resolve()?.showsAlone(id) ?? true }
    func safariRun() -> HostSafariRun? { resolve()?.safariRun() }
    func restartSafari(pid: pid_t) async -> HostSafariRestart { await resolve()?.restartSafari(pid: pid) ?? .notRestarted("the host engine is off") }
    func startBehind(bundleId: String) async -> (app: HostApp?, why: String) { await resolve()?.startBehind(bundleId: bundleId) ?? (nil, "the host engine is off") }
    func liveFollowers() -> (follow: Int, visible: Int) { resolve()?.liveFollowers() ?? (0, 0) }
    var knownAppMinimums: [String: CGSize] { resolve()?.knownAppMinimums ?? [:] }
    func toolbarsRest(_ ids: [HostID]) async -> String? { await resolve()?.toolbarsRest(ids) }
    func focusPages(_ ids: [HostID]) async -> String? { await resolve()?.focusPages(ids) }
    func chromeAct(_ id: HostID, _ action: HostChromeAction) async -> Bool { await resolve()?.chromeAct(id, action) ?? false }
    func chromeDrawn(_ id: HostID) { resolve()?.chromeDrawn(id) }
    func holdPick() -> Int? { resolve()?.holdPick() }
    func releasePick(_ token: Int) async { await resolve()?.releasePick(token) }
}

extension Shell {
    // Margin's window going into full screen (its first entry, from macOS's slide; a later one, once in; or in already
    // as the engine starts): leftover full-screen Spaces holding only placeholder tiles taken away by the Dock's exit
    // under the screen's cover, once the window is shown in its Space (HostEngine `exitLeftovers`,
    // decisions/2026-12-18-leftover-space-exit.md).
    func exitLeftovers(_ controller: MarginWindowController) {
        guard !options.harness, let host, host.exitsLeftovers, !controller.isClosed else { return }
        let number = controller.number
        Task { [weak controller] in
            await host.exitLeftovers(marginWindow: number, marginSpace: { [weak controller] in
                guard let controller, controller.isFullScreen, !controller.isClosed else { return nil }
                return host.hostingSpace(ofWindow: number, allowDesktop: false)
            }, shown: { [weak controller] in
                guard let controller else { return false }
                return !controller.isClosed && controller.isShown && controller.isFullScreen && controller.window.isVisible && controller.onCurrentSpace()
            })
        }
    }

    // The engine's hooks to the session (the Safari windows it asks for, its loading steps, its events): when the
    // session is made with an engine already there, or when the engine starts after the session.
    func wire(_ host: HostEngine, to session: HostedSession) {
        // (At quit the session waits for a copy's answer no longer than the engine's own quit does: its quitWait.)
        session.options.quitWait = host.options.quitWait
        host.requestSafariWindow = { [weak session] profile in await session?.requestSafariWindow(profile) }
        host.requestRoleWindow = { [weak session] profile, role in await session?.requestSafariWindow(profile, role: role) }
        host.requestBrowserWindow = { [weak session] profile, item in await session?.requestBrowserWindow(profile, item: item) }
        host.hostedWindows = { [weak session] list in session?.hostedWindows(list) }
        host.closeSafariWindow = { [weak session] profile, id in await session?.closeSafariWindow(profile, id) ?? false }
        let links = ShellHostedLinks(shell: self)
        host.safariCopyWindows = { profile in links.copyWindows(of: profile) }
        host.safariFullScreen = { [weak session] profile, id, on in await session?.safariFullScreen(profile, id, on) ?? false }
        host.safariFocus = { [weak session] profile, id in await session?.safariFocus(profile, id) ?? false }
        host.safariLinked = { [weak session] profile in await session?.safariLinked(profile) ?? false }
        host.loading = { [weak session] id in session?.loading(id) }
        host.coverDrawn = { [weak session] in await session?.coverDrawn() }
        host.hostedTile = { [weak session] on in session?.hostedTile(on) }
        host.hostedWindow = { [weak session] number in session?.hosted(number) }
        host.liveFrameLanded = { [weak session] number in
            guard let session, let id = session.resizing else { return }
            (session.window(id) as? MarginWindowController)?.followedFrame(number)
        }
        host.presentLiveFrame = { [weak session] in
            guard let session, let id = session.resizing else { return }
            await (session.window(id) as? MarginWindowController)?.presentLiveFrame()
        }
        host.hostedClosed = { [weak session] number in session?.hostedClosed(number) }
        host.layoutDrawn = { [weak session] in session?.layoutDrawn() }
        host.onMinimum = { [weak session] width in session?.minimum(width) }
        host.onAppMinimums = { [weak session] in session?.appMinimumsChanged() }
        host.cover = { [weak session] number in session?.cover(number) }
        host.others = { [weak session] number in session?.others(number) }
        host.front = { [weak session] read in session?.front(read) }
        host.onRoute = { [weak session] id, route in session?.routeChanged(id, route) }
        host.onChrome = { [weak session] id, json in session?.chromeChanged(id, json) }
        host.onKeysHeld = { [weak session] id, bundle, keys in session?.keysHeld(id, bundle: bundle, keys) }
        // (All panes active: the apps kept active, for the pane click tap.)
        host.onKeptActive = { [weak self] pids in self?.marginWindows?.keptActiveChanged(pids) }
        host.screenCover = { [weak self, weak host] on in
            self?.marginWindows?.screenCover(on, shell: host?.marginWindow) ?? false
        }
        host.refreshWindowControls = { [weak self] in
            for c in self?.marginWindows?.controllers ?? [] { c.refreshWindowControls() }
        }
        // A windowed app's page: its backings on its Desktop, under Margin's window's own panel (WindowAppSurface.swift).
        host.presentDesktopPage = { [weak self, weak host] p in
            self?.marginWindows?.controllers.first { $0.number == p.shell }?.presentDesktopPage(p, here: { [weak host] in
                host?.desktopPageHere(p.token) == true
            }, spaces: { [weak host] number in host?.windowSpaces(number) }, front: { [weak host] in host?.frontPid },
               keys: { [weak host] pid, window in host?.keysInPlace(pid, window) == true }) == true
        }
        host.updateDesktopPage = { [weak self] p in
            self?.marginWindows?.controllers.first { $0.number == p.shell }?.updateDesktopPage(p) == true
        }
        host.desktopPageReady = { [weak self, weak host] p in
            guard let c = self?.marginWindows?.controllers.first(where: { $0.number == p.shell }),
                  let backings = c.desktopBackings, backings.documents == p.windows else { return false }
            return host?.desktopBackingsHere(p, backings: Array(backings.numbers.values)) == true && c.desktopBackingsReady
        }
        host.desktopShownAgain = { [weak self] p in
            self?.marginWindows?.controllers.first { $0.number == p.shell }?.desktopShownAgain()
        }
        host.dismissDesktopPage = { [weak self] p in
            self?.marginWindows?.controllers.first { $0.number == p.shell }?.dismissDesktopPage()
        }
        host.screenCoverAbove = { [weak self] in self?.marginWindows?.screenCoverAbove ?? false }
        host.screenCoverDrawn = { [weak self] in self?.marginWindows?.screenCoverDrawn ?? true }
        host.onBand = { [weak self] shell, band in self?.marginWindows?.setBand(band, shell: shell) ?? 0 }
        host.measuredSplit = { [weak self] shell in self?.marginWindows?.controllers.first { $0.number == shell }?.paneLayout }
        host.onBare = { [weak self] on in self?.marginWindows?.setSafariBare(on) }
        host.prepareScreenCover = { [weak self, weak session, weak host] in
            guard let self, let session, let host else { return }
            await self.takeCoverPage(session, shell: host.marginWindow, engine: { host.seenWindows() }) { host.host(ofWindow: $0) }
        }
        let before = host.onEvent
        // (A notification of a hosted app's: the shell's read now, then fast for a while: the hosting core's schedule.)
        host.onWake = { [weak self] in self?.soon() }
        host.onEvent = { [weak self, weak session] event in
            before?(event)
            session?.hostEvent(event)
            // A host just shown: the engine's poll every 0.1 s for the next two seconds, beside the shell's own (macOS's
            // own full-screen change can still finish after the show: a window that ends up in no Space, or off the
            // screen, is brought back at the first read: 2026-11-17, check10).
            if case .shown = event { self?.pollAfterShow() }
            // Any event of the engine's: the shell's own read, which then goes on every `restPoll` while something is
            // hosted. (Found on the real screen, 2026-11-17: with only apps hosted and no browser's copy linked nothing
            // had started the reads, so the poll that brings a strayed window back, lets another window in front and
            // keeps Margin's keys never ran.)
            self?.soon()
        }
    }

    // (The 20 polls at 0.1 s after each show are the schedule's now: a show is activity, its looks come every 0.1 s for
    // 2 s through the shell's own read, one run of them however many shows.)
    func pollAfterShow() { soon() }

    // The source Margin's windows draw, and the session that hosts what they show: the library's, made once.
    func makeHostedSource() -> MarginWindowSource {
        // (Margin's own settings in the library's set, seeded once from what a window drew before: the app's defaults read.)
        let profiles = DataSetWindowSource(data: data, library: library, pick: { [weak self] in self?.hostedProfile() }, keeper: options.harness ? nil : .appDefaults,
                                           settingsKeeper: options.harness ? nil : .appDefaults)
        hostedSettings = profiles
        // (Asking before ⌘Q turned off before it was a setting, "Always quit" in the app's defaults (`MarginAskBeforeQuit`
        // NO): carried into Settings › Apps once, so its switch shows what Margin does.)
        if !options.harness, profiles.drawnSettings[Shell.askBeforeQuitSetting] == nil, !options.asksBeforeQuit() {
            profiles.perform("updateSettings", ["patch": [Shell.askBeforeQuitSetting: false]])
            Diagnostics.note("quit: asking before ⌘Q was off in the app's defaults: Settings › Apps says so now")
        }
        // (A key changed in Margin's Settings held at once: the keys come from these settings.)
        profiles.onKeys = { [weak self] in self?.hostedKeysChanged() }
        // (Margin as macOS's default browser: Settings › Browsing's switch, the core's one question: LINK-ROUTING.md.)
        if !options.harness { profiles.defaultBrowser = .system }
        // (Settings › Browser: the browser web pages open in, and what each needs, read from their files: ShellBrowsers.swift.)
        if !options.harness {
            profiles.chooseBrowser = { [weak self] id in self?.chooseBrowser(id) ?? false }
            profiles.browserSetup = { [weak self] in self?.browserSetup() ?? [:] }
        }
        // (The pages' JavaScript JIT as this start has it: Settings › Tabs' "Use less memory" says when it differs.)
        profiles.pageJIT = { [weak self] in self?.pages.jit }
        // The engine looked up at each call: Margin's window (and so this session) is made when Margin is opened by hand,
        // before the private calls are checked and the engine started (seen 2026-11-15: the session kept the stand-in).
        let engine = LateHostEngine { [weak self] in self?.host }
        StartTrace.mark("its settings read")
        let session = HostedSession(library: library, engine: engine, links: ShellHostedLinks(shell: self), options: options.hostedOptions ?? HostedSession.Options())
        StartTrace.mark("its session's core made")
        if let name = UserDefaults.standard.string(forKey: "MarginHostedSafari"), !options.harness { session.options.safariBundles.insert(name) }
        // (`defaults write com.unibox.margin MarginResumeLast -bool NO`: the launcher at every launch, the last item never shown by itself.)
        if !options.harness, !HostedSession.resumesLast(setting: UserDefaults.standard.object(forKey: HostedSession.resumeKey)) {
            session.options.resumesLast = false
            Diagnostics.note("hosted: the last item isn't shown at launch (\(HostedSession.resumeKey) is NO)")
        }
        session.appName = { [weak self] id in self?.installedAppName(id) }
        hosted = session
        // The palette's engine: the one macOS's web search record names (Safari's), followed as it changes.
        if !options.harness {
            let record = SearchEngineRecord { [weak session] said in session?.searchEngine(identifier: said.identifier, name: said.name) }
            searchRecord = record
            record.start()
            StartTrace.mark("the search engine read")
        }
        session.marginActive = { NSApp.isActive }
        // (AppKit's own activation is refused while Safari is the active app (macOS's cooperative activation: 2026-12-10
        // 20:20:59, "Safari still active after 500 ms", the woken window then came up in full screen): Margin made the
        // window server's front process too, as a click on its window would (`makeMarginFront`, the menu bar's way).)
        session.activateMargin = { [weak self] in
            NSApp.activate()
            if let host = self?.host, host.marginWindow != 0 { _ = host.makeMarginFront(window: host.marginWindow) }
        }
        session.inviteSafari = { [weak self] in self?.link.inviteSafari() }
        session.safariActive = { NSWorkspace.shared.frontmostApplication?.bundleIdentifier == safariIdentifier }
        if let host { wire(host, to: session); prepareBrowserOnce() }
        openApp = { [weak session] id in session?.openApp(id, windowId: nil) }
        openLink = { [weak session] url, facts, then in session?.openLink(url, windowId: nil, front: facts.front, area: facts.area, then: then) }
        // The first run, nothing imported: a space to start in, named by the person in the UI's editor (the core's:
        // core/session/first_run.rs).
        session.firstRun()
        StartTrace.mark("its first run checked")
        Diagnostics.note("Margin's window: the library's \(library.spaces().count) space(s), \(library.items().count) item(s); hosting \(host == nil ? "off (no host engine)" : "on")")
        let source = LibraryWindowSource(library: library, session: session, profileSource: profiles)
        source.onTheme = { [weak self] name, payload, window in self?.themeAsked(name, payload, window: window) }
        source.onSuggest = { [weak self] fetch in self?.fetchSuggestions(fetch) }
        source.onNewWindow = { [weak self] from in
            guard let windows = self?.marginWindows else { return }
            windows.openNew(from: from.flatMap { id in windows.controllers.first { $0.id == id } })
        }
        source.onBrowserFix = { [weak self] browser, action in self?.browserFix(browser, action) }
        return source
    }

    // The person's default browser made ready out of sight (HostedSession.prepareBrowser), once both the session and the
    // engine are up (either may come first), in the background: Margin's own window isn't held up for it.
    func prepareBrowserOnce() {
        guard let session = hosted, host != nil, !browserPrepared else { return }
        browserPrepared = true
        // (`defaults write com.unibox.margin MarginPrepareBrowser -bool NO`: no browser started or asked for a window at
        // launch; the first web item opens it then. The on-screen checks that use only their own test apps set it.)
        if !options.harness, UserDefaults.standard.object(forKey: "MarginPrepareBrowser") as? Bool == false {
            session.preparationOver() // (the item shown last isn't held for it)
            return Diagnostics.note("hosted: browser not prepared at launch (MarginPrepareBrowser is NO)")
        }
        let setting = UserDefaults.standard.string(forKey: DefaultBrowser.key)
        // (After the launch's recovery: a Safari the last Margin started, which it quits, isn't the person's.)
        let host = host
        Task {
            await host?.recovered()
            await session.prepareBrowser(setting: setting)
        }
    }

    // Margin's windows joined to the session: which window is which, their page areas, the first run's editor.
    func joinHosted(_ windows: MarginWindows) {
        guard let session = hosted else { return }
        session.options.hostsWindowed = windows.options.hostsWindowed
        // (A Margin window brought in front takes back its item from another one; one closed forgets its card.)
        windows.onKey = { [weak session] id in session?.focused(id) }
        windows.onClosing = { [weak self, weak session] controller, done in
            guard let session else { return done() }
            // (What it shows parked first, then the apps parked in its Space given back out of it: HostEngine
            // `releaseGroup`.)
            let number = controller.window.windowNumber
            session.windowClosing(controller) { [weak self] in
                guard let host = self?.host, host.groupMembers(ofMarginWindow: number) > 0 else { return done() }
                Task { @MainActor in
                    await host.releaseGroup(ofMarginWindow: number)
                    done()
                }
            }
        }
        // (Up to 2 s each: a member's return through its spare, or the last one's exit from full screen; and 2 s for an
        // app still settling from its exit before it's hidden: HostEngine `releaseSettleWait`.)
        windows.newWindowHeld = { [weak self, weak session] in
            (self?.host?.busy ?? false, session?.resuming != nil)
        }
        windows.closeHold = { [weak self] controller in
            let members = self?.host?.groupMembers(ofMarginWindow: controller.window.windowNumber) ?? 0
            return members > 0 ? 3 + 2 * Double(members) : nil
        }
        windows.onClosed = { [weak session] id, quitting in session?.windowClosed(id, quitting: quitting) }
        session.window = { [weak windows] id in
            guard let windows else { return nil }
            if let id { return windows.controllers.first { $0.id == id } }
            return windows.front
        }
        session.windowIds = { [weak windows] in windows?.controllers.map(\.id) ?? [] }
        windows.onPageRect = { [weak session] controller, _ in session?.pageRectChanged(controller) }
        windows.onReady = { [weak session] controller in session?.pageDrawn(controller) }
        windows.onLeavingFullScreen = { [weak session] controller in session?.leavingFullScreen(controller) }
        windows.onLeftFullScreen = { [weak session] controller in
            session?.leftFullScreen(controller)
            if session?.options.hostsWindowed == true { session?.pageAreaBack(controller) }
        }
        windows.onFirstEntry = { [weak self, weak session] controller in
            // (Queued as macOS's slide begins, before the item the window shows again: `exitLeftovers`.)
            self?.exitLeftovers(controller)
            guard let self, !self.options.harness, let host = self.host,
                  UserDefaults.standard.object(forKey: "MarginPrepareBrowser") as? Bool != false else { return }
            Task { [weak controller, weak session] in
                guard let controller, !controller.isClosed else { return }
                await session?.startSafariDuringEntry(controller, host: host)
            }
        }
        windows.onEnteredFullScreen = { [weak self, weak session] controller in
            self?.exitLeftovers(controller)
            session?.enteredFullScreen(controller)
        }
        windows.onPagePress = { [weak session] controller, at in session?.pagePressed(controller, at: at) }
        windows.onPaneClick = { [weak session] controller, result in session?.paneClicked(controller, result) }
        windows.onWindowPressed = { [weak self] window in self?.host?.windowPressed(window) }
        // All panes active (PanesActive.swift): the split and the front app to the engine, its front process to the tap.
        windows.onPanesActive = { [weak self] scene in self?.host?.panesShown(scene) }
        windows.onFrontApp = { [weak self] pid in self?.host?.frontChanged(pid) }
        windows.showSpace = { [weak self] window in self?.host?.showSpace(of: window) ?? false }
        windows.onWindowMoved = { [weak self] pid, window in self?.host?.windowDragged(pid: pid, window: window, ended: true) }
        windows.paneFronting = { [weak self] in self?.host?.paneFronting }
        windows.paneDelivery = { [weak self] in self?.host?.paneDelivery }
        windows.onCaughtPress = { [weak session] controller, at in session?.caughtPress(controller, at: at) }
        windows.onCardRect = { [weak session] controller in session?.cardRectChanged(controller) }
        windows.onPanes = { [weak session] controller in session?.pageRectChanged(controller) }
        windows.onFieldClosed = { [weak session] controller in session?.fieldClosed(controller) }
        windows.onOpen = { [weak session] controller in session?.resumeLast(controller) }
        windows.hostedCorners = { [weak self] window in self?.skyLight?.cornerRadii(of: window) }
        // (Colours once picked by hand for windowed apps, before they were the apps' own, live (2026-12-22): nothing reads them.)
        for key in UserDefaults.standard.dictionaryRepresentation().keys where key.hasPrefix("MarginWindowColors.") { UserDefaults.standard.removeObject(forKey: key) }
        windows.windowedApp = { [weak self] number in self?.host?.windowedAppPID(number) }
        windows.windowSizesItself = { [weak self] number in self?.host?.sizesItself(number) == true }
        windows.onSpaceShown = { [weak self] shell in
            guard let host = self?.host, host.marginWindow == shell else { return }
            host.marginSpaceShown()
        }
        windows.hostedBounds = { [weak self] window in self?.skyLight?.modelBounds(of: window) ?? MarginWindowController.serverBounds(window) }
        windows.onSidebarResizing = { [weak session] controller, on, divider, keep in session?.sidebarResizing(controller, on, divider: divider, keep: keep) }
        windows.onCounts = { [weak self] _ in self?.updateHostedKeys() }
        windows.onDisplay = { [weak self] controller, display in self?.host?.displayChanged(display, marginWindow: controller.window.windowNumber) }
        windows.apps = { [weak self] in self?.appsJSON ?? "null" }
        windows.holdsMenu = { [weak session] in session?.startupShown == true }
        windows.takeFront = { [weak self] window in self?.host?.makeMarginFront(window: window) ?? false }
    }

    // The installed app's name as the catalog read it (Finder's).
    func installedAppName(_ bundleId: String) -> String? {
        guard let json = appsJSON, let list = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [JSONObject] else { return nil }
        return list.first { $0["bundleId"] as? String == bundleId }?["name"] as? String
    }

    // ---- Margin's keys while hosting (Shortcuts.swift ShortcutSet.hostedActive) ----

    // Held while Margin or an app it hosts is in front (with a Margin window on the current Space), let go otherwise;
    // the combinations Margin's own settings say (the ones its Settings page edits: `hostedKeyBindings`), over the
    // defaults. The quit guard (⌘Q, ⌥⌘Q) by the same rule, while Margin asks before it quits (ShellQuit.swift).
    func updateHostedKeys() {
        let own = ProcessInfo.processInfo.processIdentifier
        let windows = marginWindows?.controllers ?? []
        let hostedPids = Set(host?.hosts.values.map(\.pid) ?? [])
        let here = options.harness ? !windows.isEmpty : windows.contains { $0.window.isVisible && $0.onCurrentSpace() }
        let active = ShortcutSet.hostedActive(frontPid: apps.frontPid, ownPid: own, hostedPids: hostedPids, marginWindowOpen: !windows.isEmpty, marginOnCurrentSpace: here)
        if active { rebindHostedKeys() }
        // (Which app took the front is said by its bundle id: 2026-11-17's log let go and held the keys again and again
        // and couldn't say which app came between.)
        if active != shortcuts.isActive {
            let front = active ? "" : apps.frontPid.flatMap { NSRunningApplication(processIdentifier: $0)?.bundleIdentifier }.map { " (\($0))" } ?? ""
            Diagnostics.note("Margin's keys \(active ? "held: Margin or an app it hosts is in front" : "let go: another app is in front\(front)")")
        }
        shortcuts.set(active: active)
        let guards = ShortcutSet.guardsQuit(asks: asksBeforeQuit, quitting: hostQuitting || quitsAsked > 0, frontPid: apps.frontPid, ownPid: own, hostedPids: hostedPids,
                                            marginWindowOpen: !windows.isEmpty, marginOnCurrentSpace: here)
        if guards != shortcuts.guardsQuit { Diagnostics.note("⌘Q \(guards ? "is Margin's first: it asks before it quits" : "let go: the front app's own")") }
        shortcuts.setQuitGuard(active: guards)
        let appKeys = ShortcutSet.guardsAppKeys(quitting: hostQuitting || quitsAsked > 0, frontPid: apps.frontPid, ownPid: own, hostedPids: hostedPids,
                                                marginWindowOpen: !windows.isEmpty, marginOnCurrentSpace: here)
        if appKeys != shortcuts.guardsAppKeys { Diagnostics.note("a hosted app's ⌘W, ⌘M, ⌘H, ⌃⌘F \(appKeys ? "are Margin's while it's in front" : "let go")") }
        shortcuts.setAppKeyGuard(active: appKeys)
        // (⌘P and ⌘S only while the host in front is a Safari window: passed on to it under Margin's backdrop. Chrome's
        // and Edge's print preview is in their page: their keys are theirs.)
        let frontSafari = host?.hosts.values.contains { host in
            guard host.pid == apps.frontPid, host.safariWindow != nil, case .safariWindow = host.target else { return false }
            return true
        } ?? false
        let safariKeys = ShortcutSet.guardsSafariKeys(quitting: hostQuitting || quitsAsked > 0, frontPid: apps.frontPid, ownPid: own, hostedPids: hostedPids,
                                                      marginWindowOpen: !windows.isEmpty, marginOnCurrentSpace: here, frontSafari: frontSafari)
        if safariKeys != shortcuts.guardsSafariKeys { Diagnostics.note("a hosted Safari window's ⌘P, ⌘S \(safariKeys ? "are Margin's while it's in front (passed on to it)" : "let go")") }
        shortcuts.setSafariKeyGuard(active: safariKeys)
        // (⌘O while a quick window has the keys: Open in ⟨space⟩, its bar's; Safari's own everywhere else.)
        let quickKeys = ShortcutSet.guardsQuickKeys(frontQuick: marginWindows?.quickBars.front(appPid: apps.frontPid) != nil, quitting: hostQuitting || quitsAsked > 0)
        if quickKeys != shortcuts.guardsQuickKeys { Diagnostics.note("⌘O \(quickKeys ? "is a quick window's Open in while it has the keys" : "let go: the front window's own")") }
        shortcuts.setQuickKeyGuard(active: quickKeys)
        // (Its prompt up and neither Margin nor an app it hosts in front any more: never left up.)
        if !active, quitPrompt != nil { quitPrompt?.choose(.left) }
        reportPresence(windows: windows, hostedPids: hostedPids)
    }

    // ---- whether the person sees Margin's windows (picture in picture's start as they leave: the core's pip.rs) ----

    // The facts only, said to the core on each change (the rule, a window seen or not, is the core's `Presence::seen`):
    // the app in front (Margin; an app Margin hosts, by its process or, while it's being opened, its bundle; another
    // app with a Dock icon; or one with none, a launcher's or a menu bar app's panel over the screen), and the Margin
    // windows on a Space shown now (visible, not minimized, Margin not hidden), and whether Margin is placing a window
    // of an app it hosts (a host preparing). Not in a test harness, whose windows aren't on a real Space: the core takes
    // every window as seen then.
    nonisolated static func presenceFront(frontPid: pid_t, ownPid: pid_t, hostedPids: Set<pid_t>, hostedBundles: Set<String>, bundle: String?, regular: Bool) -> String {
        if frontPid == ownPid { return "margin" }
        if hostedPids.contains(frontPid) || bundle.map(hostedBundles.contains) == true { return "hosted" }
        return regular ? "app" : "panel"
    }

    private func reportPresence(windows: [MarginWindowController], hostedPids: Set<pid_t>) {
        guard !options.harness, let pid = apps.frontPid, let hosted else { return }
        let app = NSRunningApplication(processIdentifier: pid)
        var bundles = Set<String>()
        for h in host.map({ Array($0.hosts.values) }) ?? [] {
            switch h.target {
            case .app(let bundle): bundles.insert(bundle)
            case .safariWindow: bundles.insert(host?.options.safariBundle ?? safariIdentifier)
            case .browserWindow: if let b = h.target.chromium?.bundle { bundles.insert(b) }
            }
        }
        let front = Self.presenceFront(frontPid: pid, ownPid: ProcessInfo.processInfo.processIdentifier, hostedPids: hostedPids, hostedBundles: bundles,
                                       bundle: app?.bundleIdentifier, regular: app?.activationPolicy == .regular)
        let shown = NSApp.isHidden ? [] : windows.filter { $0.window.isVisible && !$0.window.isMiniaturized && $0.onCurrentSpace() }.map(\.id)
        // (Margin placing a hosted window: its own Space can leave the screen for a moment then, its doing.)
        let preparing = host?.hosts.values.contains { $0.phase == .preparing } ?? false
        hosted.presence(front: front, shown: shown, app: app?.bundleIdentifier, preparing: preparing)
    }

    // The keys Margin holds, from its own settings (DataSetWindowSource `keyBindings`, the core's `settings_bindings`; no
    // settings source yet: the defaults). A linked copy's own `keys` message isn't read: the extension's settings aren't
    // what Margin's Settings edit (2026-12-01: a key changed there was kept and shown but never held).
    var hostedKeyBindings: [Combo: AppCommand] { hostedSettings?.keyBindings ?? ShortcutSet.bindings }

    // Those of them held for what's in front now. (A hosted app in front: the sidebar key stays with it, and ⌘L, ⌘D,
    // ⌘1–9… unless it's a browser (Safari's window, Chrome's or Edge's); a numbered key with no space or row behind it
    // in the window the keys go to (runHosted's) isn't held, so the app in front gets the press.)
    func rebindHostedKeys() {
        let own = ProcessInfo.processInfo.processIdentifier
        let windows = marginWindows?.controllers ?? []
        let front = host?.hosts.values.first { $0.pid == apps.frontPid }
        let browser = front.map { ShortcutSet.hostIsBrowser(target: $0.target, safariWindow: $0.safariWindow, bundles: Set(options.bundleIds.values)) } ?? false
        // (The window Margin's keys go to: the core's, app_keys.rs `key_window`.)
        let target = hosted?.keysWindow().flatMap { id in windows.first { $0.id == id } }
        let counts = target?.rowCounts
        shortcuts.rebind(ShortcutSet.held(hostedKeyBindings, marginInFront: apps.frontPid == own, browser: browser,
                                          spaces: counts?.spaces, items: counts?.items))
    }

    // Margin's settings changed (a key changed in its Settings, Reset, the set's own settings): held at once while the
    // keys are held, the combinations dropped let go (AppShortcuts.rebind); let go now, kept for the next hold.
    func hostedKeysChanged() {
        rebindHostedKeys()
        if shortcuts.isActive { Diagnostics.note("Margin's keys from its settings again: \(shortcuts.bindings.count) held") }
    }

    // A key of Margin's while hosting: to the Margin window hosting (else the front one), whose page does it as its own
    // (the palette; the sidebar; the next or previous item of its space, an app or a web item, shown as a sidebar pick;
    // the next or previous space: overlay.ts), or a new Margin window.
    func runHosted(_ command: AppCommand, isRepeat: Bool) {
        guard let windows = marginWindows else { return }
        // (Each press said, never a held key's repeats: whether a key reached Margin at all is then in its log, 2026-11-19:
        // ⌥⌘↓ after Journal's Touch ID prompt did nothing and the log couldn't say whether Margin heard it.)
        if !isRepeat { Diagnostics.note("Margin's key: \(command.rawValue), the front app \(apps.frontPid.flatMap { NSRunningApplication(processIdentifier: $0)?.bundleIdentifier } ?? "unread")") }
        // (Which window, what its page is told, and when not at all, is the core's: core/session/app_keys.rs.)
        guard let r = hosted?.runKey(command.rawValue, isRepeat: isRepeat) else { return }
        if r["refused"] != nil { return }
        if r["newWindow"] as? Bool == true { windows.openNew(from: int(r["window"]).flatMap { id in windows.controllers.first { $0.id == id } }); return }
        guard let id = int(r["window"]), let w = windows.controllers.first(where: { $0.id == id }), let push = r["push"] as? String else { return }
        if command == .palette { Diagnostics.note("the palette's key: sent to Margin's window \(w.id)") }
        w.push(push)
        hostedKeysRun.append("\(command.rawValue) → \(w.id)")
        if hostedKeysRun.count > 50 { hostedKeysRun.removeFirst(hostedKeysRun.count - 50) }
    }
    func runAppKey(_ key: AppKey) {
        guard let host, let pid = apps.frontPid, host.hosts.values.contains(where: { $0.pid == pid }) else {
            // (⌘P and ⌘S are never swallowed: whatever's in front now has them as pressed.)
            if key.safariOnly, let host, let pid = apps.frontPid { _ = host.passKey(pid: pid, key) }
            return
        }
        let started = Diagnostics.now()
        Task { @MainActor [weak self] in
            guard let self else { return }
            let target = await host.keyWindow(pid: pid)
            let at: JSONObject = switch target {
            case .hosted(let id): ["kind": "hosted", "host": id.raw]
            case .other(let n): ["kind": "other", "number": n]
            case .unread: ["kind": "unread"]
            }
            // (What it does in that window is the core's: core/session/app_keys.rs; carried out here.)
            let r = self.hosted?.appKey(key.rawValue, at: at) ?? ["done": "no session: nothing"]
            var done = r["done"] as? String ?? ""
            switch r["do"] as? String {
            case "closeTab":
                let w = int(r["window"]).flatMap { n in self.marginWindows?.controllers.first { $0.id == n } }
                if let w { w.run(.closeTab); done = "Close Tab in Margin's window \(w.id) (\(at["host"] as? String ?? ""))" } else { done = "no Margin window: nothing" }
            case "closeOther":
                let n = int(r["number"]) ?? 0
                done = await host.closeOther(pid: pid, window: n) ? "its window \(n) closed (its close button)" : "its window \(n) has no close button Accessibility can press: nothing"
            case "minimizeOther":
                let n = int(r["number"]) ?? 0
                done = await host.minimizeOther(pid: pid, window: n) ? "its window \(n) minimized" : "its window \(n) didn't minimize: nothing"
            case "sheetKey":
                // (A hosted Safari window's ⌘P or ⌘S: passed on under Margin's backdrop, its window centred on its pane;
                // the run is the core's, host/sheet.rs.)
                done = await host.sheetKey(HostID(raw: r["host"] as? String ?? ""), pid: pid, key)
            case "passKey":
                done = host.passKey(pid: pid, key) ? "passed on to its app as pressed" : "not passed on (refused)"
            default:
                // (⌘P and ⌘S never swallowed, even with no session's word.)
                if key.safariOnly { done = host.passKey(pid: pid, key) ? "passed on to its app as pressed (\(done))" : "not passed on (refused)" }
            }
            Diagnostics.note("\(key.name) in a hosted app: \(done), \(Diagnostics.ms(since: started))")
            self.hostedKeysRun.append("\(key.name) → \(done)")
            if self.hostedKeysRun.count > 50 { self.hostedKeysRun.removeFirst(self.hostedKeysRun.count - 50) }
        }
    }
}

extension Shell {
    // The engine's suggestions for what's typed in a Margin window's palette (the core's `fetch`, core/session/suggest.rs):
    // sent, the answer given to the core, what it says pushed to that window's page, and the next request it hands
    // out (what was typed meanwhile) sent after it: one in flight a window, none waiting on a timer.
    func fetchSuggestions(_ fetch: JSONObject) {
        guard let window = int(fetch["window"]), let seq = int(fetch["seq"]) else { return }
        Task { @MainActor [weak self] in
            let (status, body) = await SuggestionFetch.send(fetch)
            guard let self, let session = self.hosted else { return }
            let out = session.suggestAnswer(window: window, seq: seq, status: status, body: body)
            if let push = out["push"] as? JSONObject, let text = jsonString(push) {
                self.marginWindows?.controllers.first { $0.id == window }?.push(text)
            }
            if let next = out["fetch"] as? JSONObject { self.fetchSuggestions(next) }
        }
    }
}

// (Whether `Shell.answer` has answered.)
private final class AnswerOnce { var done = false }

extension Shell {
    // How long a cover's page picture is waited for (HostEngine `prepareScreenCover`): Safari's capture of a full-screen
    // page and its answer, ~100–250 ms on the real Mac, the first after Safari started past 0.5 s (a split's first pane
    // as it was restored, 2026-12-20); past it, no cover, as before. Waited with Margin's page live, its loaders moving.
    static let coverPageWait: TimeInterval = 0.8

    // A picture of the Safari page that shows through Margin's window `shell`'s page area, taken by its copy
    // (`hostPicture`, `whole`) for the screen's cover about to go up over a new Safari window's ask (MarginWindows
    // `coverPage`): its first preview card's window, which Safari opens in a full-screen Space of its own while its main
    // window is in Margin's, showed that Space and the Desktop for ~2 s with no cover (Tirth, 2026-12-19;
    // decisions/2026-12-19-first-card-under-cover.md). A split's panes each have theirs (`hostOf`: the engine's host of a
    // window), one after another, `coverPageWait` for one, twice that at most for several: a pane opened beside them ran
    // with no cover, its show under a bare freeze past its 1.7 s (decisions/2026-12-20-split-pane-under-cover.md).
    // Nothing taken when nothing shows through, a window that does isn't a Safari page's, or a picture is late; those
    // taken are dropped if what's shown changed meanwhile.
    func takeCoverPage(_ session: HostedSession, shell: Int, engine: () -> [Int] = { [] }, hostOf: (Int) -> (id: HostID, profile: String?, copy: Int?)?) async {
        guard let windows = marginWindows else { return }
        guard let seen = windows.seenThrough(shell: shell, engine: engine()) else {
            Diagnostics.note("Margin's window \(shell): its page's picture for the screen's cover: none (\(windows.seenThroughWhyNot(shell: shell)))")
            return
        }
        let id = seen.id
        let open = session.open
        let shownItem = session.shown[id]
        let items = session.layout[id]?.items ?? shownItem.map { [$0] } ?? []
        // (Each window's own picture, asked of its copy by the window alone: whatever it shows in front, what's on the
        // screen, one of the copy's own windows. Asked by its item, a split's main read "not the tab in front" while the
        // split was restored, and before the session said its items there were none to ask by.)
        var asks: [(number: Int, frame: CGRect, item: String?, profile: String, copy: Int)] = []
        for w in seen.windows {
            var why: String?
            if let host = hostOf(w.number) {
                let item = items.first { open[$0]?.host == host.id }
                if !host.id.raw.hasPrefix("safari:") { why = "not a Safari page's: \(host.id.raw)" }
                else if let profile = item.flatMap({ open[$0]?.profile }) ?? host.profile {
                    if let copy = session.safariWindows[SafariKey(profile, host.id.safariRole)] ?? host.copy {
                        asks.append((w.number, w.frame, item, profile, copy))
                    } else { why = "no copy's window for \(host.id)" }
                } else { why = "no profile for \(host.id)" }
            } else { why = "no host of it" }
            if let why {
                Diagnostics.note("Margin's window \(id): \(seen.windows.count > 1 ? "its panes' pictures" : "its page's picture") for the screen's cover: none (window \(w.number): \(why))")
                return
            }
        }
        let t0 = CACurrentMediaTime()
        let budget = Shell.coverPageWait * Double(min(asks.count, 2))
        var parts: [MarginWindows.CoverPage.Part] = []
        for a in asks {
            let left = budget - (CACurrentMediaTime() - t0)
            let answer = left > 0.02 ? await Shell.answer(within: left) {
                await session.links.request(profile: a.profile, "hostPicture", ["windowId": a.copy, "whole": true])
            } : nil
            let ms = Int((CACurrentMediaTime() - t0) * 1000)
            guard let answer else {
                Diagnostics.note("Margin's window \(id): its page's picture for the screen's cover not taken within \(ms) ms\(asks.count > 1 ? " (window \(a.number), \(parts.count) of \(asks.count) taken)" : "")")
                return
            }
            guard answer.error == nil, let data = answer.result?["data"] as? String, let image = Shell.pageImage(data) else {
                let why = answer.error ?? (answer.result?["why"] as? String) ?? "none given"
                Diagnostics.note("Margin's window \(id): its page's picture for the screen's cover: none (\(why); window \(a.number), the copy's \(a.copy), \(ms) ms)")
                return
            }
            parts.append(MarginWindows.CoverPage.Part(window: a.number, image: image, frame: a.frame))
        }
        let ms = Int((CACurrentMediaTime() - t0) * 1000)
        guard session.shown[id] == shownItem, let now = windows.seenThrough(shell: shell, engine: engine()), now.id == id,
              now.windows.count == seen.windows.count,
              zip(now.windows, seen.windows).allSatisfy({ $0.number == $1.number && $0.frame == $1.frame }),
              asks.allSatisfy({ a in hostOf(a.number).map { h in a.item.map { session.open[$0]?.host == h.id } ?? true } == true }) else {
            Diagnostics.note("Margin's window \(id): its page's picture for the screen's cover dropped: what it shows changed meanwhile")
            return
        }
        // (Drawn back to front as the window server has them, the screen as it is: a cut pane's window, wider than its
        // pane and tucked under the pane beside it (docs/PEEK-SPLIT.md §4b), drawn in the layout's order lay over that
        // pane in the cover's picture, then jumped back under it as the cover let go (a split grown, 2026-12-20).)
        parts = MarginWindows.CoverPage.backToFront(parts, front: MarginWindowController.serverOrder())
        windows.coverPage = MarginWindows.CoverPage(shell: shell, parts: parts, at: Date())
        let sizes = parts.map { "\($0.image.width)×\($0.image.height)" }.joined(separator: ", ")
        Diagnostics.note("Margin's window \(id): \(parts.count > 1 ? "its \(parts.count) panes' pictures" : "its page's picture") for the screen's cover taken in \(ms) ms (\(sizes))")
    }

    // `work`'s answer, or nil once `seconds` have passed first (the work goes on, its answer then dropped).
    static func answer<T>(within seconds: TimeInterval, _ work: @escaping @MainActor () async -> T) async -> T? {
        let once = AnswerOnce()
        return await withCheckedContinuation { (go: CheckedContinuation<T?, Never>) in
            Task { @MainActor in
                let value = await work()
                guard !once.done else { return }
                once.done = true
                go.resume(returning: value)
            }
            Task { @MainActor in
                try? await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
                guard !once.done else { return }
                once.done = true
                go.resume(returning: nil)
            }
        }
    }

    // A JPEG or PNG data URL's picture (16 MiB at most), nil: not one.
    static func pageImage(_ text: String) -> CGImage? {
        guard text.utf8.count <= 16 * 1024 * 1024,
              let prefix = ["data:image/jpeg;base64,", "data:image/png;base64,"].first(where: { text.hasPrefix($0) }),
              let bytes = Data(base64Encoded: String(text.dropFirst(prefix.count))),
              let source = CGImageSourceCreateWithData(bytes as CFData, nil), CGImageSourceGetCount(source) == 1 else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, nil)
    }
}
