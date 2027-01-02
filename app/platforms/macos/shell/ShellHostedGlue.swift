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
    func browserServerId(_ browser: String, _ profile: String) -> String? {
        shell?.browserProfiles[browser]?.browserRead?.first { $0.margin == profile }?.serverId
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
    func openBehind(_ target: HostTarget, in placement: HostPlacement, marginWindow: Int) async -> (HostID?, why: String) { (nil, "the host engine is off") }
    func show(_ id: HostID) async -> HostResult { .failed(.margin, "the host engine is off") }
    func close(_ id: HostID) async {}
    func pageRectChanged(_ placement: HostPlacement) async -> Bool { false }
    func parkShown(why: String) async {}
    var shown: HostID? { nil }
    var hasHosts: Bool { false }
    func isHosted(_ id: HostID) -> Bool { false }
    var shownWindow: Int? { nil }
    func activateShown(at point: CGPoint?) async {}
    func hostingSpace(ofWindow number: Int, allowDesktop: Bool) -> UInt64? { nil }
    func target(ofWindow number: Int) -> HostTarget? { nil }
    func launchedPid(bundleId: String) -> pid_t? { nil }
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
    func openBehind(_ target: HostTarget, in placement: HostPlacement, marginWindow: Int) async -> (HostID?, why: String) { await engine.openBehind(target, in: placement, marginWindow: marginWindow) }
    func show(_ id: HostID) async -> HostResult { await engine.show(id) }
    func close(_ id: HostID) async { await engine.close(id) }
    func closeOutOfSight(_ id: HostID) async { await engine.closeOutOfSight(id) }
    func pageRectChanged(_ placement: HostPlacement) async -> Bool { await engine.pageRectChanged(placement) }
    func parkShown(why: String) async { await engine.parkShown(why: why) }
    var shown: HostID? { engine.shown }
    var hasHosts: Bool { engine.hasHosts }
    func isHosted(_ id: HostID) -> Bool { engine.isHosted(id) }
    func overToolbar(_ window: Int, _ press: @escaping () async -> Bool) async -> Bool? { await engine.overToolbar(window, press) }
    func overBrowserToolbar(_ window: Int, waits: Double, _ press: @escaping (Int) async -> Int?) async -> Bool? { await engine.overBrowserToolbar(window, waits: waits, press) }
    func copyWindow(of number: Int) -> Int? { engine.copyWindow(of: number) }
    func warns(_ id: HostID) async -> Bool { await engine.warns(id) }
    var shownWindow: Int? { engine.shownWindow }
    func activateShown(at point: CGPoint?) async { await engine.activateShown(at: point) }
    func hostingSpace(ofWindow number: Int, allowDesktop: Bool) -> UInt64? {
        engine.hostingSpace(ofWindow: number, allowDesktop: allowDesktop)
    }
    func target(ofWindow number: Int) -> HostTarget? { engine.target(ofWindow: number) }
    func launchedPid(bundleId: String) -> pid_t? { resolve()?.launchedPid(bundleId: bundleId) }
    func start(bundleId: String) async -> HostApp? { await resolve()?.start(bundleId: bundleId) }
    func hideWoken(bundleId: String, profile: String) { resolve()?.hideWoken(bundleId: bundleId, profile: profile) }
    func stopHidingWoken(bundleId: String) { resolve()?.stopHidingWoken(bundleId: bundleId) }
    func releaseWoken(bundleId: String) { resolve()?.releaseWoken(bundleId: bundleId) }
    func wokenWindows(bundleId: String, profile: String) -> Int { resolve()?.wokenWindows(bundleId: bundleId, profile: profile) ?? 0 }
    func wokenCopies(profile: String) -> [Int] { resolve()?.wokenCopies(profile: profile) ?? [] }
    func closeWoken(bundleId: String, profile: String) async -> (closed: Int, left: Int) { await resolve()?.closeWoken(bundleId: bundleId, profile: profile) ?? (0, 0) }
    func pressAway(bundleId: String, _ press: () -> Bool) async -> Bool {
        guard let engine = resolve() else { return press() }
        return await engine.pressAway(bundleId: bundleId, press)
    }
    func appRuns(bundleId: String) -> Bool? { resolve()?.appRuns(bundleId: bundleId) }
    func canCloseRestoredSafari(pid: pid_t) async -> Bool { await resolve()?.canCloseRestoredSafari(pid: pid) ?? false }
    var quitting: Bool { resolve()?.quitting ?? false }
    func ranOn(_ pid: pid_t) -> Bool { resolve()?.ranOn(pid) ?? false }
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
    var lacksAccess: HostStep? { resolve()?.lacksAccess }
    func startBehind(bundleId: String) async -> (app: HostApp?, why: String) { await resolve()?.startBehind(bundleId: bundleId) ?? (nil, "the host engine is off") }
    func liveFollowers() -> (follow: Int, visible: Int) { resolve()?.liveFollowers() ?? (0, 0) }
    var knownAppMinimums: [String: CGSize] { resolve()?.knownAppMinimums ?? [:] }
    func focusPages(_ ids: [HostID]) async -> String? { await resolve()?.focusPages(ids) }
    func copyWindowByPlace(_ id: HostID, profile: String) -> Int? { resolve()?.copyWindowByPlace(id, profile: profile) }
    func turn(to desk: Int, marginWindow: Int) async { await resolve()?.turn(to: desk, marginWindow: marginWindow) }
    func leave(desk: Int) async { await resolve()?.leave(desk: desk) }
    func forget(_ id: HostID) async { await resolve()?.forget(id) }
    func comesAlong(_ id: HostID, to desk: Int) -> Bool { resolve()?.comesAlong(id, to: desk) ?? true }
    func holdPick(most: Double) -> Int? { resolve()?.holdPick(most: most) }
    func comesOver(_ id: HostID) { resolve()?.comesOver(id) }
    func releasePick(_ token: Int) async { await resolve()?.releasePick(token) }
}

extension Shell {
    // The engine's hooks to the session (the Safari windows it asks for, its loading steps, its events): when the
    // session is made with an engine already there, or when the engine starts after the session.
    func wire(_ host: HostEngine, to session: HostedSession) {
        // (At quit the session waits for a copy's answer no longer than the engine's own quit does: its quitWait.)
        session.options.quitWait = host.options.quitWait
        // (Another tab in front in a page's window: its item's own windows with it.)
        let changed = session.onChange
        session.onChange = { [weak host] in changed?(); host?.itemsChanged() }
        host.requestSafariWindow = { [weak session] profile in await session?.requestSafariWindow(profile) }
        host.requestRoleWindow = { [weak session] profile, role in await session?.requestSafariWindow(profile, role: role) }
        host.requestBrowserWindow = { [weak session] profile, item, role, behind in await session?.requestBrowserWindow(profile, item: item, role: role, background: behind) }
        host.browserLinked = { [weak session] in session?.links.browserProfiles($0).isEmpty == false }
        host.requestPrivate = { [weak session] in await session?.requestPrivate($0, $1) }
        host.strayWindow = { [weak session] in await session?.strayWindow($0, $1) }
        host.listsWindow = { [weak session] in await session?.listsWindow($0, $1) }
        host.leftPrivate = { [weak session] in await session?.leftPrivate($0, $1, shown: $2) ?? .no }
        session.onPrivateAccess = { [weak self] browser, allowed in
            self?.privateAccess[browser] = allowed
            self?.hostedSettings?.readBrowserSetup()
        }
        session.onPrivateOutside = { [weak self] in await self?.privateOutside($0) ?? .unread }
        host.itemToolbar = { [weak session] in await session?.itemToolbar($0, item: $1, on: $2, bounds: $3, background: $4) }
        host.holdPage = { [weak session] in await session?.holdPage($0, $1, on: $2) ?? false }
        host.hostedWindows = { [weak session] list in session?.hostedWindows(list) }
        host.closeSafariWindow = { [weak session] profile, id in await session?.closeSafariWindow(profile, id) ?? false }
        let links = ShellHostedLinks(shell: self)
        host.safariCopyWindows = { profile in links.copyWindows(of: profile) }
        host.safariCopyLink = { profile in links.linkEpoch(of: profile) }
        host.safariLinked = { [weak session] profile, wanted in await session?.safariLinked(profile, wakeIf: wanted) ?? false }
        host.safariExtensionOff = { [weak session] in session?.waker.extensionOff == true }
        host.pagesAhead = { [weak session] in await session?.pagesAhead() }
        host.loading = { [weak session] id in session?.loading(id) }
        host.coverDrawn = { [weak session] in await session?.coverDrawn() }
        host.hostedWindow = { [weak self, weak session] number in
            session?.hosted(number)
            self?.privateInFront()
        }
        host.liveFrameLanded = { [weak session] number in
            guard let session, let id = session.resizing else { return }
            (session.window(id) as? MarginWindowController)?.followedFrame(number)
        }
        host.hostedClosed = { [weak session] number in session?.hostedClosed(number) }
        host.layoutDrawn = { [weak session] in session?.layoutDrawn() }
        host.onAppMinimums = { [weak session] in session?.appMinimumsChanged() }
        host.others = { [weak session] number in session?.others(number) }
        host.onKeysHeld = { [weak session] id, bundle, keys in session?.keysHeld(id, bundle: bundle, keys) }
        host.refreshWindowControls = { [weak self] in
            for c in self?.marginWindows?.controllers ?? [] { c.refreshWindowControls() }
        }
        host.onBare = { [weak self] on in self?.marginWindows?.setSafariBare(on) }
        host.openItems = { [weak session] id in session?.open.filter { $0.value.host == id }.map(\.key) ?? [] }
        host.cameBack = { [weak session] in session?.cameBack($0) }
        // (Taken back before Margin's window was there: said now.)
        if let run = host.safari { host.onBare?(run.pinned) }
        if !host.back.isEmpty { session.cameBack(host.back) }
        let before = host.onEvent
        // (A notification of a hosted app's: the shell's read now, then fast for a while: the hosting core's schedule.)
        host.onWake = { [weak self] in self?.soon() }
        host.onEvent = { [weak self, weak session] event in
            before?(event)
            session?.hostEvent(event)
            // A host just shown: the engine's poll every 0.1 s for the next two seconds, beside the shell's own (macOS's
            // own full-screen change can still finish after the show: a window that ends up in no Space, or off the
            // screen, is brought back at the first read: 2026-11-17, check10).
            if case .shown = event {
                self?.pollAfterShow()
                if let self { self.briefSettings.activity.changed(self) }
            }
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
        profiles.updates = ownUpdates
        profiles.errors = errors
        // (Asking before ⌘Q turned off before it was a setting, "Always quit" in the app's defaults (`MarginAskBeforeQuit`
        // NO): carried into Settings › Apps once, so its switch shows what Margin does.)
        if !options.harness, profiles.drawnSettings[Shell.askBeforeQuitSetting] == nil, !options.asksBeforeQuit() {
            profiles.perform("updateSettings", ["patch": [Shell.askBeforeQuitSetting: false]])
            Diagnostics.note("quit: asking before ⌘Q was off in the app's defaults: Settings › Apps says so now")
        }
        // (A key changed in Margin's Settings held at once: the keys come from these settings.)
        profiles.onKeys = { [weak self] in
            self?.hostedKeysChanged()
            self?.smartSettingsChanged()
            self?.showAppIcon()
        }
        showAppIcon()
        // (Margin as macOS's default browser: Settings › Browsing's switch, the core's one question: LINK-ROUTING.md.)
        if !options.harness { profiles.defaultBrowser = .system; profiles.windowLogin = !trial }
        // (Settings › Browser: the browser web pages open in, and what each needs, read from their files: ShellBrowsers.swift.)
        if !options.harness {
            library.perform("browser.remember", ["browser": DefaultBrowser.chosen])
            library.observe { [weak self] changes in
                guard let self, changes.contains("imports") || changes.contains("spaces") else { return }
                if changes.contains("imports"), !self.trial, let browser = self.pageChoice["browser"] as? String {
                    UserDefaults.standard.set(browser, forKey: DefaultBrowser.key)
                }
                self.hostedSettings?.readBrowserSetup()
            }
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
        if !options.harness { session.copiesKept = .appDefaults() }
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
            self?.marginWindows?.asksFront()
            NSApp.activate()
            if let host = self?.host, host.marginWindow != 0 { _ = host.makeMarginFront(window: host.marginWindow) }
        }
        session.inviteSafari = { [weak self] in self?.link.inviteSafari() }
        if !options.harness {
            session.browserSilent = { [weak self] browser in
                self?.browserStages[browser] = "silent"
                self?.hostedSettings?.readBrowserSetup()
            }
            session.browserFiles = { [weak self] browser in
                guard let self else { return nil }
                return .init(hostFile: "ok", extensionState: self.everLinked(browser) ? "on" : "missing", profilesOn: self.linkedProfiles(browser).count)
            }
        }
        let fixes = CardFixes(over: { [weak session] in _ = session?.uiRequest("failed.over", $0) }, safari: { [weak self] opens in
            guard let host = self?.host else { return false }
            // (Not running, and Margin may start its own: opened by macOS it would be the person's, to be quit again before a page.)
            if SafariAX.trusted, host.safariRun() == nil { _ = await host.start(bundleId: safariIdentifier) }
            return await host.safariForPerson(opens)
        })
        session.onFailedCard = { [weak self, weak session, weak fixes] window, why, app in
            fixes?.card(window, why, app)
            if let why, session?.isPrivate(window) == false { self?.errors?.card(why) }
        }
        session.readSafariExtension = { [weak fixes] in if let fixes { fixes.reads($0, $1) } else { $1(nil) } }
        cardFixes = fixes
        watchBrowsersQuit()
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
        source.onBring = { [weak self] name, payload, window in
            guard let self, !self.options.harness else { return }
            self.bringing.perform(self, name, payload, window)
        }
        source.onTheme = { [weak self] name, payload, window in self?.themeAsked(name, payload, window: window) }
        source.onBrief = { [weak self] name, payload, window in self?.briefAsked(name, payload, window: window) }
        source.onAsk = { [weak self] event, window in
            self?.askFromPage(event, window: window) ?? ["ok": false, "code": "gone"]
        }
        source.onHistoryClear = { [weak self] payload in
            guard let self else { return }
            var event: JSONObject = ["clear": true]
            if payload["range"] as? String == "hour" { event["since"] = self.library.now() - 3_600_000 }
            if payload["range"] as? String == "today" { event["since"] = payload["since"] }
            if let asking = self.asking { asking.take([event]) }
            else { ShellAsk(self).take([event]) }
        }
        source.onHand = { [weak self] name in self?.asking?.changed(name) }
        source.onSuggest = { [weak self] fetch in self?.fetchSuggestions(fetch) }
        source.onNewWindow = { [weak self] from, isPrivate, opens in
            guard let windows = self?.marginWindows else { return }
            windows.openNew(from: from.flatMap { id in windows.controllers.first { $0.id == id } }, private: isPrivate, palette: !opens)
        }
        source.onSettingsWindow = { [weak self] in self?.marginWindows?.settingsInNormal() }
        source.onPrivateAllow = { [weak self] browser in self?.privateSwitch(browser) }
        source.onBrowserFix = { [weak self] browser, action in self?.browserFix(browser, action) }
        source.onUpdates = { [weak self] what in self?.ownUpdates?.perform(what) }
        source.onScriptError = { [weak self] at in self?.errors?.happened(.script, at) }
        source.onCardFix = { [weak self] why in
            if CardFixes.permission(why) != nil { self?.browserFix("margin", "access") }
            else { self?.cardFixes?.fix(why) }
        }
        return source
    }

    // The person's default browser made ready out of sight (HostedSession.prepareBrowser), once both the session and the
    // engine are up (either may come first), in the background: Margin's own window isn't held up for it.
    func prepareBrowserOnce() {
        guard let session = hosted, host != nil, !browserPrepared else { return }
        if startQuietly { session.preparationOver(); return }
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
        windows.onTabKey = { [weak session] id in session?.cycled(windowId: id) }
        windows.onClosing = { [weak session] controller, done in
            guard let session else { return done() }
            session.windowClosing(controller, then: done) // (what it shows parked first)
        }
        windows.newWindowHeld = { [weak self, weak session] in
            (self?.host?.switching ?? false, session?.resuming != nil)
        }
        windows.switching = { [weak self] in self?.host?.switching ?? false }
        windows.askOn = { [weak self] in self?.smartEnabled("smartAsk") == true }
        windows.showAsk(smartEnabled("smartAsk"))
        windows.onRecordsKeys = { [weak self] in self?.updateHostedKeys() }
        // (A private one: its pages first, by their own close.)
        windows.onClosesPages = { [weak session] controller, done in session?.closesPages(controller, then: done) ?? false }
        windows.onClosed = { [weak self, weak session] id, quitting in
            (windows.source as? LibraryWindowSource)?.privateClosed(id)
            self?.asking?.closed(id)
            self?.cardFixes?.card(id, nil, nil) // (its card went with it)
            session?.windowClosed(id, quitting: quitting)
        }
        session.onCallOver = { [weak windows] in windows?.sendStates() }
        let changed = session.onChange
        session.onChange = { [weak self] in
            changed?()
            guard let self else { return }
            self.briefSettings.activity.changed(self)
        }
        library.observe { [weak self] collections in
            guard let self else { return }
            if collections.contains("spaces") {
                self.briefSettings.activity.forgetMissingSpaces(Set(self.library.spaces().map(\.id)))
            }
        }
        session.window = { [weak windows] id in
            guard let windows else { return nil }
            if let id { return windows.controllers.first { $0.id == id } }
            // (Not one on its way out: a link that comes meanwhile waits for the next.)
            guard let front = windows.front, front.closeHeld else { return windows.front }
            return windows.controllers.last { !$0.closeHeld }
        }
        session.windowIds = { [weak windows] in windows?.controllers.map(\.id) ?? [] }
        windows.onPageRect = { [weak session] controller, _ in session?.pageRectChanged(controller) }
        windows.onReady = { [weak session, weak windows] controller in
            session?.pageDrawn(controller)
            // (Without Margin's permission at all, what it needs is said where it's set up.)
            guard SafariAX.trusted, let own = windows?.own, let why = own.toSay() else { return }
            controller.push(#"{"type":"hostNote","kind":"desktop-\#(why.rawValue)"}"#)
        }
        windows.onLeavingFullScreen = { [weak session] controller in session?.leavingFullScreen(controller) }
        windows.onLeftFullScreen = { [weak session] controller in
            session?.leftFullScreen(controller)
            if session?.options.hostsWindowed == true { session?.pageAreaBack(controller) }
        }
        windows.onEnteredFullScreen = { [weak session] controller in session?.enteredFullScreen(controller) }
        windows.onPagePress = { [weak session] controller, at in session?.pagePressed(controller, at: at) }
        windows.paneActivator = { [weak self] in self?.paneActivator }
        windows.onPaneClick = { [weak session] controller, result in session?.paneClicked(controller, result) }
        windows.onWindowPressed = { [weak self] window in self?.host?.windowPressed(window) }
        windows.onComesUp = { [weak self] window, done in Task { await self?.host?.comesUp(for: window); done() } }
        windows.onWindowZoomed = { [weak self] window in self?.host?.windowZoomed(window) }
        windows.onFrontApp = { [weak self] pid in self?.host?.frontChanged(pid) }
        windows.onWindowMoved = { [weak self] pid, window in self?.host?.windowDragged(pid: pid, window: window, ended: true) }
        windows.onCaughtPress = { [weak session] controller, at in session?.caughtPress(controller, at: at) }
        windows.onCardRect = { [weak session] controller in session?.cardRectChanged(controller) }
        windows.onPanesMove = { [weak self] in self?.host?.panesMove() }
        windows.onPanes = { [weak session] controller in session?.pageRectChanged(controller) }
        windows.onFieldKeys = { [weak self] in
            if self?.shortcuts.isActive == true { self?.rebindHostedKeys() } // (`typed`)
            self?.tellMenuKeys()
        }
        windows.onFieldClosed = { [weak session] controller in session?.fieldClosed(controller) }
        windows.onOpen = { [weak session, weak windows] controller in
            if controller.isPrivate { (windows?.source as? LibraryWindowSource)?.privateOpened(controller.id, from: controller.openedFrom) }
            session?.resumeLast(controller)
        }
        windows.hostedCorners = { [weak self] window in PublicOnly.on ? [16, 16, 16, 16] : self?.skyLight?.cornerRadii(of: window) }
        // (Colours once picked by hand for windowed apps, before they were the apps' own, live (2026-12-22): nothing reads them.)
        for key in UserDefaults.standard.dictionaryRepresentation().keys where key.hasPrefix("MarginWindowColors.") { UserDefaults.standard.removeObject(forKey: key) }
        windows.windowedApp = { [weak self] number in self?.host?.windowedAppPID(number) }
        windows.buttonsOf = { [weak self] number in self?.host?.buttonsPid(number) }
        windows.hungOver = { [weak self] in self?.host?.hungOver }
        windows.shutToolbar = { [weak self] in self?.host?.shutToolbar() }
        windows.titleInView = { [weak self] number in self?.host?.titleInView(number) }
        windows.pageFramed = { [weak self] number in self?.host?.pageFramed(number) }
        windows.staysPut = { [weak self] number in self?.host?.staysPut(number) }
        windows.windowSizesItself = { [weak self] number in self?.host?.sizesItself(number) == true }
        windows.hostedBounds = { [weak self] window in self?.skyLight?.modelBounds(of: window) ?? MarginWindowController.serverBounds(window) }
        windows.onSidebarResizing = { [weak session] controller, on, divider, keep in session?.sidebarResizing(controller, on, divider: divider, keep: keep) }
        windows.onCounts = { [weak self] _ in self?.updateHostedKeys() }
        // (From one window of an app to another of its, on another display: the same app is in front.)
        windows.pressedBeside = { [weak self] in
            for wait in [0.05, 0.3] { DispatchQueue.main.asyncAfter(deadline: .now() + wait) { MainActor.assumeIsolated { self?.updateHostedKeys() } } }
        }
        windows.apps = { [weak self] in self?.appsJSON ?? "null" }
        windows.windowTitle = { [weak self] in self?.windowTitle($0.id) }
        windows.menuFacts = { [weak self] in self?.menuFacts($0?.id) ?? MarginMenuFacts() }
        windows.onRestartToUpdate = { [weak self] in self?.ownUpdates?.restart() }
        windows.holdsMenu = { [weak session] in session?.startupShown == true }
        windows.takeFront = { [weak self] window in self?.host?.makeMarginFront(window: window) ?? false }
    }

    // "Work – Mail": its space and what it shows (never logged).
    func windowTitle(_ window: Int) -> String? {
        if hosted?.isPrivate(window) == true { return MarginWindowController.privateTitle }
        let space = library.space(ofWindow: window).flatMap { library.spaceName($0) }
        let item = hosted?.shown[window].flatMap { library.chatItem($0) }
        // (A private window's: its name alone, never a page's.)
        let shown = hosted?.shown[window].flatMap { hosted?.open[$0] }.flatMap { host?.hosts[$0.host]?.privateName }
            ?? [item?["customTitle"], item?["title"]].lazy.compactMap { ($0 as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) }.first { !$0.isEmpty }
        let title = [space, shown.map { String($0.prefix(80)) }].compactMap { $0 }.joined(separator: " – ")
        return title.isEmpty ? nil : title
    }
    // The keys Margin's menu bar shows: the ones Settings › Shortcuts has now. With a page or an app in front, whose menus
    // Margin's bar stands in for, only those held there: the others are the page's or the app's, ⌘, the browser's own settings.
    // (A field of Margin's open over it: Margin's all, the menu's own keys work then.)
    func tellMenuKeys() {
        let ours = !shortcuts.isActive || apps.frontPid == ProcessInfo.processInfo.processIdentifier || fieldOpen
        marginWindows?.setMenuKeys(ours ? typed(hostedKeyBindings.filter { $0.value != .askIntelligence || smartEnabled("smartAsk") }) : heldKeys, settings: ours)
    }
    private var fieldOpen: Bool { marginWindows?.controllers.contains(where: \.pageWantsKeyboard) == true }
    // Without the keys that type a letter of the keyboard's language, Polish's ⌥S, wherever the person types: in a page, an app
    // or a field of Margin's.
    private func typed(_ keys: [Combo: AppCommand]) -> [Combo: AppCommand] {
        apps.frontPid == ProcessInfo.processInfo.processIdentifier && !fieldOpen ? keys : KeyboardLetters.whileTyping(keys)
    }
    // What the menus go by, for that window (nil: none open, the spaces alone).
    func menuFacts(_ window: Int?) -> MarginMenuFacts {
        var facts = MarginMenuFacts()
        facts.update = ownUpdates?.updates.isReady == true
        facts.toolbar = marginWindows?.controllers.first { $0.id == window }?.toolbarShown
        // (A private one: its own pages, and nothing of the library.)
        if let window, let its = marginWindows?.controllers.first(where: { $0.id == window }), its.isPrivate {
            let pages = hosted?.privateRows(window) ?? [], front = pages.last
            facts.isPrivate = true
            facts.closes = !pages.isEmpty || [.minimized, .outside, .failed, .elsewhere].contains(its.pageState)
            facts.item = front != nil
            facts.web = front?["bare"] as? Bool == true
            return facts
        }
        if let window, let hosted {
            facts.split = hosted.layout[window]?.split != nil
            // (As the core's `closeTab` goes: session/ui.rs.)
            let carded = [.minimized, .outside, .failed, .elsewhere].contains(marginWindows?.controllers.first { $0.id == window }?.pageState ?? .empty)
            facts.closes = hosted.shown[window] != nil || hosted.requested[window] != nil || carded || hosted.littleArcs[window] != nil
                || hosted.cards.values.contains { $0.window == window && $0.open }
        }
        if let id = window.flatMap({ hosted?.shown[$0] }), let item = library.chatItem(id) {
            facts.item = true
            facts.pinned = (item["pinnedBy"] as? String)?.isEmpty == false
            if case .web? = library.target(ofItem: id) { facts.web = ["http", "https"].contains(URL(string: item["url"] as? String ?? "")?.scheme?.lowercased() ?? "") }
        }
        facts.closed = { [library] in !library.liveValues("archive").isEmpty }
        let spaces = library.spaces()
        facts.spaces = spaces.map { [$0.value["emoji"], $0.value["name"]].compactMap { $0 as? String }.filter { !$0.isEmpty }.joined(separator: " ") }
        facts.space = window.flatMap { library.space(ofWindow: $0) }.flatMap { id in spaces.firstIndex { $0.id == id } }
        return facts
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
        let hostedPids = (host?.pids ?? []).subtracting(besidePid.map { [$0] } ?? []) // (its Safari's too, with no page of its own shown yet)
        let here = options.harness ? !windows.isEmpty : windows.contains { $0.window.isVisible && $0.onCurrentSpace() }
        // (A shortcut recorded in Margin's Settings, its page with the keys: every one but ⌘Q reaches it.)
        let records = windows.contains(where: \.recordingKeys)
        // (A Desktop on its way for a new window: macOS has Finder in front there for a third of a second, and a second ⌘N opened a window of its.)
        let opens = !windows.isEmpty && marginWindows?.own?.arriving == true
        let active = !records && ShortcutSet.hostedActive(frontPid: opens ? own : apps.frontPid, ownPid: own, hostedPids: hostedPids, marginWindowOpen: !windows.isEmpty, marginOnCurrentSpace: here || opens)
        if active { rebindHostedKeys() }
        // (Which app took the front is said by its bundle id: 2026-11-17's log let go and held the keys again and again
        // and couldn't say which app came between.)
        if active != shortcuts.isActive {
            let front = active ? "" : apps.frontPid.flatMap { NSRunningApplication(processIdentifier: $0)?.bundleIdentifier }.map { " (\($0))" } ?? ""
            Diagnostics.note("Margin's keys \(active ? "held: Margin or an app it hosts is in front" : records ? "let go: its Settings record a shortcut" : "let go: another app is in front\(front)")")
        }
        shortcuts.set(active: active)
        tellMenuKeys()
        let guards = ShortcutSet.guardsQuit(asks: asksBeforeQuit, quitting: hostQuitting || quitsAsked > 0, frontPid: apps.frontPid, ownPid: own, hostedPids: hostedPids,
                                            marginWindowOpen: !windows.isEmpty, marginOnCurrentSpace: here)
        if guards != shortcuts.guardsQuit { Diagnostics.note("⌘Q \(guards ? "is Margin's first: it asks before it quits" : "let go: the front app's own")") }
        shortcuts.setQuitGuard(active: guards)
        let appKeys = !records && ShortcutSet.guardsAppKeys(quitting: hostQuitting || quitsAsked > 0, frontPid: apps.frontPid, ownPid: own,
                                                hostedPids: hostedPids, personsPid: host?.personsBrowser,
                                                marginWindowOpen: !windows.isEmpty, marginOnCurrentSpace: here)
        if appKeys != shortcuts.guardsAppKeys { Diagnostics.note("a hosted app's ⌘W, ⌘M, ⌘H, ⌃⌘F \(appKeys ? "are Margin's while it's in front" : "let go")") }
        privateKeys = privateFront
        shortcuts.setAppKeyGuard(active: appKeys, private: privateKeys)
        // (⌘O while a quick window has the keys: Open in ⟨space⟩, its bar's; Safari's own everywhere else.)
        let quickKeys = ShortcutSet.guardsQuickKeys(frontQuick: quickOpenHeld || marginWindows?.quickBars.front(appPid: apps.frontPid) != nil, quitting: hostQuitting || quitsAsked > 0)
        if quickKeys != shortcuts.guardsQuickKeys { Diagnostics.note("⌘O \(quickKeys ? "is a quick window's Open in while it has the keys" : "let go: the front window's own")") }
        shortcuts.setQuickKeyGuard(active: quickKeys)
        // (Its prompt up and neither Margin nor an app it hosts in front any more: never left up.)
        if !active, !records, quitPrompt != nil { quitPrompt?.choose(.left) }
        reportPresence(windows: windows, hostedPids: hostedPids)
    }

    // An app Margin hosts is in front with a window that isn't Margin's, on another display than its Desktop: a link's small one,
    // or one of its own the person has there. The keys are that window's, as they are with Margin's Desktop out of sight.
    private var besidePid: pid_t? {
        guard !options.harness, NSScreen.screens.count > 1, marginWindows?.desktop != nil, let host, let pid = apps.frontPid, host.pids.contains(pid), case let unseen = host.unseen,
              let front = CGWindowSource().onScreen()?.first(where: { $0.pid == pid && $0.isWindow && !unseen.contains($0.number) }), !host.hosts.values.contains(where: { $0.window == front.number }) else { return nil }
        return host.placement.display.contains(CGPoint(x: front.bounds.midX, y: front.bounds.midY)) ? nil : pid
    }

    // ---- whether the person sees Margin's windows (picture in picture's start as they leave: the core's pip.rs) ----

    // The facts only, said to the core on each change (the rule, a window seen or not, is the core's `Presence::seen`):
    // the app in front (Margin; an app Margin hosts, by its process or, while it's being opened, its bundle; another
    // app with a Dock icon; or one with none, a launcher's or a menu bar app's panel over the screen), and the Margin
    // windows on a Space shown now (visible, not minimized, Margin not hidden). Not in a test harness, whose windows
    // aren't on a real Space: the core takes every window as seen then.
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
            case .browserWindow: if let b = h.target.itemPage?.bundle { bundles.insert(b) }
            case .privateWindow: bundles.insert(h.app.bundleId)
            }
        }
        if host?.pids.contains(pid) == true, !hostedPids.contains(pid) { bundles = [] } // (`besidePid`)
        let front = Self.presenceFront(frontPid: pid, ownPid: ProcessInfo.processInfo.processIdentifier, hostedPids: hostedPids, hostedBundles: bundles,
                                       bundle: app?.bundleIdentifier, regular: app?.activationPolicy == .regular)
        let shown = NSApp.isHidden ? [] : windows.filter { $0.window.isVisible && !$0.window.isMiniaturized && $0.onCurrentSpace() }.map(\.id)
        hosted.presence(front: front, shown: shown, app: app?.bundleIdentifier)
    }

    // The keys Margin holds, from its own settings (DataSetWindowSource `keyBindings`, the core's `settings_bindings`; no
    // settings source yet: the defaults). A linked copy's own `keys` message isn't read: the extension's settings aren't
    // what Margin's Settings edit (2026-12-01: a key changed there was kept and shown but never held).
    var hostedKeyBindings: [Combo: AppCommand] { hostedSettings?.keyBindings ?? ShortcutSet.bindings }

    // Those of them held for what's in front now. (A hosted app in front: ⌘L, ⌘D,
    // ⌘1–9… unless it's a browser (Safari's window, Chrome's or Edge's), and the ones `typed` leaves out; a numbered key with
    // no space or row behind it in the window the keys go to (runHosted's) isn't held, so the app in front gets the press.)
    func rebindHostedKeys() { shortcuts.rebind(heldKeys) }
    private var heldKeys: [Combo: AppCommand] {
        let own = ProcessInfo.processInfo.processIdentifier
        let windows = marginWindows?.controllers ?? []
        let shown = host?.shown.flatMap { host?.hosts[$0] }
        let front = shown?.pid == apps.frontPid ? shown : host?.hosts.values.first { $0.pid == apps.frontPid }
        let browser = front.map { $0.paged || ShortcutSet.hostIsBrowser(target: $0.target, safariWindow: $0.safariWindow, bundles: Browsers.bundles) } ?? false
        // (The window Margin's keys go to: the core's, app_keys.rs `key_window`.)
        let target = hosted?.keysWindow().flatMap { id in windows.first { $0.id == id } }
        let counts = target?.rowCounts
        var keys = ShortcutSet.held(hostedKeyBindings, marginInFront: apps.frontPid == own, browser: browser, private: privateFront,
                                    spaces: counts?.spaces, items: counts?.items)
        // (Ask off, or all of Smart Intelligence: its key is the front app's.)
        if !smartEnabled("smartAsk") { keys = keys.filter { $0.value != .askIntelligence } }
        return typed(keys)
    }

    // A browser's private window has the keys: its tabs and its address are its browser's own there (the core's
    // `private_keeps`), as they aren't in a page of that same browser's. By which window is shown, not only by whose it is:
    // told anew as that changes with the same app in front. (One its copy made for a page has neither: Margin's keys, as over
    // any page.)
    var privateFront: Bool {
        guard let host, let id = host.shown, let h = host.hosts[id] else { return false }
        return h.isPrivate && !h.paged && h.pid == apps.frontPid
    }
    private func privateInFront() {
        guard privateFront != privateKeys else { return }
        updateHostedKeys()
        Diagnostics.note("a private window \(privateKeys ? "in front: its browser's own keys are its own" : "no longer in front: a page's keys are Margin's")")
    }

    // Margin's settings changed (a key changed in its Settings, Reset, the set's own settings): held at once while the
    // keys are held, the combinations dropped let go (AppShortcuts.rebind); let go now, kept for the next hold.
    func hostedKeysChanged() {
        rebindHostedKeys()
        tellMenuKeys()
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
        if command == .askIntelligence, !smartEnabled("smartAsk") { return }
        // (Which window, what its page is told, and when not at all, is the core's: core/session/app_keys.rs.)
        guard let r = hosted?.runKey(command.rawValue, isRepeat: isRepeat) else { return }
        if r["refused"] != nil { return }
        if r["newWindow"] as? Bool == true {
            windows.openNew(from: int(r["window"]).flatMap { id in windows.controllers.first { $0.id == id } }, private: r["private"] as? Bool == true, palette: r["opens"] as? Bool != true)
            return
        }
        guard let id = int(r["window"]), let w = windows.controllers.first(where: { $0.id == id }), let push = r["push"] as? String else { return }
        if command == .palette { Diagnostics.note("the palette's key: sent to Margin's window \(w.id)") }
        w.push(push)
        hostedKeysRun.append("\(command.rawValue) → \(w.id)")
        if hostedKeysRun.count > 50 { hostedKeysRun.removeFirst(hostedKeysRun.count - 50) }
    }
    func runAppKey(_ key: AppKey) {
        guard let host, let pid = apps.frontPid, host.hosts.values.contains(where: { $0.pid == pid }) else { return }
        // (On the Desktop it's Margin that goes, all of it.)
        if let windows = marginWindows, windows.desktop != nil, key == .hide || key == .hideOthers { return key == .hide ? windows.hide() : windows.hideOthers() }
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
            case "closeWindow":
                let w = int(r["window"]).flatMap { n in self.marginWindows?.controllers.first { $0.id == n } }
                w?.closeByPerson()
                done = w.map { "Margin's window \($0.id) closed" } ?? "no Margin window: nothing"
            case "minimize":
                let w = int(r["window"]).flatMap { n in self.marginWindows?.controllers.first { $0.id == n } }
                w?.minimize()
                done = w.map { "Margin's window \($0.id) put away" } ?? "no Margin window: nothing"
            case "fullPage":
                let w = int(r["window"]).flatMap { n in self.marginWindows?.controllers.first { $0.id == n } }
                w?.run(.fullPage)
                done = w.map { "the page alone in Margin's window \($0.id), or back" } ?? "no Margin window: nothing"
            case "closeOther":
                let n = int(r["number"]) ?? 0
                done = await host.closeOther(pid: pid, window: n) ? "its window \(n) closed (its close button)" : "its window \(n) has no close button Accessibility can press: nothing"
            case "minimizeOther":
                let n = int(r["number"]) ?? 0
                done = await host.minimizeOther(pid: pid, window: n) ? "its window \(n) put behind what's shown" : "its window \(n) left as it is: nothing shown of its app's"
            default: break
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
