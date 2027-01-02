// Margin's app (docs/MARGIN-APP.md): opened by hand, or again, it shows Margin's own window (ShellHosted.swift: a
// regular app from then on, its Dock icon and menu bar), which hosts Safari's windows and other apps in its page area.
// Started in the background (margin-helper, --background, or by the extension handler for a link) it runs on with no window and no
// Dock icon (an accessory app), linked to Margin's extension copies (app/platforms/macos/shell/Shell.swift).
// Quitting, every hosted app is given back and the copies are told first; a SIGTERM quits the same way.
// scripts/safari.sh puts a new build in place of the installed one, then sends a SIGTERM to the Margin.app it found
// running from there (a KILL after 5 s, or once its quit beat stops: QuitBeat, 30 s at most), and if Safari is running and nothing has started the new build in 2 s, opens
// it with --background (no window). Started by the extension handler for a link (2026-11-05: no login item
// needed), there's no window either: the handler's arguments never reach a sandboxed caller's app, so it leaves
// a note instead (startedForLink). Margin is the app: once the person has opened it (a window of its own shown), or
// while anything is hosted, it never quits by itself. Only one started in the background and never opened leaves
// again, after 60 s with no browser open, no copy linked and nothing hosted (IdleQuit.swift). Replaced on disk some
// other way, it notices and quits (BundleWatch.swift), and starting, it ends any other instance of its bundle first.
// Copied over the converter's by scripts/make-xcode.sh.

import Cocoa
import ServiceManagement

@main
class AppDelegate: NSObject, NSApplicationDelegate {

    // The app, as AppKit's own main would start it (the storyboard makes this delegate).
    static func main() {
        // (Started by Margin to give the Dock back should it end without its quit: that alone. DesktopLook.swift.)
        DockKeeper.runs()
        // (Started while a new version of its own is being put in its place: that one instead. updates/UpdateSwap.swift.)
        UpdateSwap.standsBack()
        StartTrace.mark("Margin's own code runs")
        // LaunchServices can inherit the environment of the tool that opened
        // Margin. In an Electron GUI this flag runs the command-line runtime
        // instead. Clear it once before AppKit starts any hosted applications.
        unsetenv("ELECTRON_RUN_AS_NODE")
        _ = NSApplicationMain(CommandLine.argc, CommandLine.unsafeArgv)
    }

    private let made: Void = StartTrace.mark("its app delegate being made (the storyboard's)")
    private let shell = Shell.forApp(showsWindow: AppDelegate.seemsOpened)
    // Not started in the background nor for a link, as far as can be told before AppKit's launch (at login too: told in it, and
    // the page asked for ahead is let go of then).
    private static let seemsOpened = !CommandLine.arguments.contains("--background") && !CommandLine.arguments.contains("--watch") && !isFresh(linkNoteAt)
    private var terminating: DispatchSourceSignal?
    // The executable as it was at launch; quits once another build is in its place.
    private var bundle: BundleWatch?
    private let registration = Registration()

    // Opened by macOS at login (a login item: SMAppService.mainApp), so it's running before Safari opens. Read while
    // the open event is current.
    private var atLogin = false
    func applicationWillFinishLaunching(_ notification: Notification) {
        StartTrace.mark("AppKit's launch: will finish")
        // (Safari's full-screen page scaling turned off before Margin starts any browser: SafariScaling.swift.)
        if !shell.trial { _ = SafariScaling.offSince }
        if let event = NSAppleEventManager.shared().currentAppleEvent, event.eventID == kAEOpenApplication,
           event.paramDescriptor(forKeyword: keyAEPropData)?.enumCodeValue == keyAELaunchedAsLogInItem {
            atLogin = true
        }
    }

    // What runs at login is the helper (decided 2026-11-10: not the whole app): margin-helper, a login agent
    // (app/platforms/macos/helper/), starts Margin.app as a browser opens, about 0.3 s, long before the browser's
    // extension asks for its link. A build without it (an Xcode run's) is Margin.app's own login item, as before.
    static let helperPlist = "com.unibox.margin.helper.plist"
    static var hasHelper: Bool {
        FileManager.default.fileExists(atPath: Bundle.main.bundleURL.appendingPathComponent("Contents/Library/LaunchAgents/\(helperPlist)").path)
    }
    private var helperOn: Bool { Self.hasHelper && SMAppService.agent(plistName: Self.helperPlist).status == .enabled }

    // Margin opens at login (asked 2026-11-07: Safari's UI never shown, not even as Safari opens: Margin has to be
    // running first). Added once; if the person turns it off in System Settings, it stays off. The app's own login
    // item, from before the helper, becomes the helper's: on if it was on (or never added), off if they'd turned it off.
    private func addLoginItemOnce() {
        let defaults = UserDefaults.standard
        if Self.hasHelper {
            guard !defaults.bool(forKey: "MarginHelperAdded") else { return }
            let appWasOn = SMAppService.mainApp.status == .enabled
            let wanted = appWasOn || !defaults.bool(forKey: "MarginLoginItemAdded")
            if appWasOn && !WindowLogin.wanted { try? SMAppService.mainApp.unregister() }
            defaults.set(true, forKey: "MarginHelperAdded")
            guard wanted else { return Diagnostics.note("Margin's login item stays off, as it was turned off (System Settings › General › Login Items)") }
            let agent = SMAppService.agent(plistName: Self.helperPlist)
            do {
                try agent.register()
                Diagnostics.note(agent.status == .requiresApproval
                    ? "margin-helper is a login item now, once allowed in System Settings › General › Login Items"
                    : "margin-helper opens at login now, and starts Margin.app when a browser opens (System Settings › General › Login Items turns it off)")
            } catch {
                Diagnostics.note("margin-helper couldn't be added to the login items: \(error.localizedDescription)")
            }
            return
        }
        let key = "MarginLoginItemAdded"
        guard !UserDefaults.standard.bool(forKey: key) else { return }
        do {
            try SMAppService.mainApp.register()
            UserDefaults.standard.set(true, forKey: key)
            Diagnostics.note("Margin.app opens at login now (System Settings › General › Login Items turns it off)")
        } catch {
            Diagnostics.note("Margin.app couldn't be added to the login items: \(error.localizedDescription)")
        }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        StartTrace.mark("AppKit's launch: did finish")
        if !movesIn() { begins() }
    }

    // Opened straight from its download: into Applications first, and nothing else until then (updates/MoveIn.swift).
    private var moveIn: MoveIn?
    private func movesIn() -> Bool {
        guard Self.seemsOpened, !atLogin, !shell.trial, early.isEmpty, ShellUpdates.fixed(place: UpdatePlace.canBeReplaced()) == .place else { return false }
        if let there = UpdatePlace.settled() {
            Diagnostics.note("opened from its download, and Margin is in \(there.deletingLastPathComponent().path) already: that one instead")
            goesOn(there)
            return true
        }
        let defaults = UserDefaults.standard, version = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? ""
        guard defaults.string(forKey: ShellUpdates.placeSaid) != version else { return false }
        Diagnostics.note("opened from its download: asked to move to Applications first")
        let asks = MoveIn(moved: { [weak self] there in
            Diagnostics.note("Margin was moved to \(there.deletingLastPathComponent().path): that one starts")
            defaults.removeObject(forKey: "MarginHelperAdded") // (macOS knows the helper by where the app was: added again from there)
            self?.goesOn(there)
        }, stays: { [weak self] in
            Diagnostics.note("not moved to Applications: Margin starts where it is")
            defaults.set(version, forKey: ShellUpdates.placeSaid)
            self?.moveIn = nil
            self?.begins()
        }, closed: { NSApp.terminate(nil) })
        moveIn = asks
        asks.show()
        return true
    }
    // (From the run loop: a quit waits in it.)
    private func goesOn(_ app: URL) {
        next = app
        RunLoop.main.perform { MainActor.assumeIsolated { NSApp.terminate(nil) } }
    }

    private func begins() {
        shell.hearsFronts() // (where the person is as a link from another app comes)
        if !shell.trial {
            findOthers()
            bundle = BundleWatch(quit: { RunLoop.main.perform { NSApp.terminate(nil) } })
            registration.heal("launch", force: false, images: Self.seemsOpened && !atLogin)
        }
        // How it started goes in the log, and is kept: only a start in the background may end in a quit by itself
        // (IdleQuit.swift), and only while the person hasn't opened Margin since.
        let quietLogin = atLogin && !WindowLogin.state.on
        watching = quietLogin || CommandLine.arguments.contains("--watch")
        let background = CommandLine.arguments.contains("--background") || quietLogin
        // (The build before this one quit for it with its window open: opened as it was, not in the background.)
        let left = atLogin || shell.trial ? nil : ReopenNote.take(), reopen = left != nil
        early += (left?.links ?? []).compactMap(URL.init(string:)) // (links that came as the last one was ending)
        spaces = left?.spaces ?? []
        // (It ended without its quit, what it had open running on: its window is the one way to them, and it's back by itself.)
        let ended = others.isEmpty && shell.lastLeftSomething
        let forLink = Self.startedForLink() && !(atLogin && !quietLogin)
        shell.beginSetUp(background: !reopen && !ended && (background || watching || forLink || !early.isEmpty))
        shell.bringing.finish = { [weak self] in
            guard let self else { return }
            shell.enterAfterSetUp()
            if !shell.trial { addLoginItemOnce() }
        }
        shell.bringing.again = { [weak self] in self?.wanted(); self?.relaunching = true; NSApp.terminate(nil) }
        if !shell.trial {
            shell.bringing.login = { [weak self] in Self.hasHelper ? self?.helperOn == true : SMAppService.mainApp.status == .enabled }
            shell.bringing.setLogin = { on in
                let service = Self.hasHelper ? SMAppService.agent(plistName: Self.helperPlist) : .mainApp
                do {
                    if on { try service.register() } else { try service.unregister() }
                } catch { Diagnostics.warn("Couldn’t change the login item") }
            }
        }
        if reopen || ended {
            watching = false // (no waiting for a browser: the person's window is open)
            StartTrace.mark("reopened: its window asked for")
            showMarginWindow()
            Diagnostics.note("Margin.app started again \(ended ? "after it ended without its quit, what it had open still there" : "after an update with its window open before, or asked for as it was ending"): Margin's own window opened")
        } else if background || forLink {
            startedInBackground = true
            if Self.seemsOpened { shell.pages.dropsAhead() }
            NSApp.setActivationPolicy(.accessory)
            Diagnostics.note(atLogin ? "Margin.app opened at login: no window" : background ? "Margin.app started with --background: no window" : "Margin.app started for a link (the extension's note): no window")
            StartTrace.done("started in the background: no window to time")
        } else {
            // Opened by the person: Margin's own window (MarginWindow.swift), a regular app with its menu bar.
            StartTrace.mark("opened by hand: its window asked for")
            showMarginWindow()
            Diagnostics.note("Margin.app opened by hand: Margin's own window")
        }
        signal(SIGTERM, SIG_IGN)
        terminating = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
        // Not from inside the handler: quitting waits on the main queue (the goodbye sent).
        terminating?.setEventHandler { [weak self] in
            self?.signalled = true
            RunLoop.main.perform { NSApp.terminate(nil) }
        }
        terminating?.resume()
        // (The login item first: whether margin-helper is on decides whether this app waits for a browser at all.)
        if !shell.startQuietly && !shell.trial { addLoginItemOnce() }
        endOthers()
    }

    // Another Margin.app of this bundle still running (one an update left, or
    // opened twice): told to quit (a SIGTERM, as safari.sh sends: no Apple
    // Event, so nothing to allow), waited for up to 2 s, or for as long as its
    // quit is under way (QuitBeat.swift; `othersMost` in all), and only then this
    // one's shell starts, so only one answers the copies and draws. A window
    // asked for meanwhile waits too: the other one's Desktop and the Dock are
    // still its own (OwnDesktop.swift, DesktopLook.swift).
    static let othersWait: TimeInterval = 2
    static let othersMost: TimeInterval = 30
    private var others: [pid_t] = []
    private var othersSince = Date()
    private var othersTimer: Timer?
    private var windowWaits = false
    private func findOthers() {
        let me = ProcessInfo.processInfo.processIdentifier
        let running = NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier ?? "com.unibox.margin")
            .map { BundleWatch.Running(pid: $0.processIdentifier, bundlePath: $0.bundleURL?.path) }
        others = BundleWatch.othersToEnd(running, me: me, bundlePath: Bundle.main.bundleURL.path)
    }
    private func endOthers() {
        guard !others.isEmpty else { return startShell() }
        for pid in others {
            Diagnostics.note("another Margin.app of this install is running (pid \(pid)): asked to quit")
            kill(pid, SIGTERM)
        }
        othersSince = Date()
        othersTimer = Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.waitForOthers() }
        }
    }
    private func waitForOthers() {
        let alive = others.filter { kill($0, 0) == 0 }
        let ended = others.filter { !alive.contains($0) }
        others = alive
        let took = Date().timeIntervalSince(othersSince)
        for pid in ended { Diagnostics.note("ended an older Margin.app (pid \(pid)) in \(Int(took * 1000)) ms") }
        guard others.isEmpty || took >= (QuitBeat.isFresh() ? Self.othersMost : Self.othersWait) else { return }
        if !others.isEmpty { Diagnostics.warn("another Margin.app (pid \(others.map(String.init).joined(separator: ", "))) is still running after \(Int(took)) s: starting anyway") }
        others = []
        othersTimer?.invalidate()
        othersTimer = nil
        // (Asked of that one as it was ending: this one's now.)
        if let left = ReopenNote.take() { early += left.links.compactMap(URL.init(string:)); spaces = left.spaces; windowWaits = true }
        if windowWaits { windowWaits = false; showMarginWindow() }
        startShell()
    }

    // Watching (opened at login, or restarted idle with --watch): no shell, no link, no web views until a browser
    // Margin works in opens; then the shell starts, in time for its copies' links.
    private var watching = false
    private var browserLaunch: NSObjectProtocol?
    private static func browserRunning() -> Bool {
        NSWorkspace.shared.runningApplications.contains { $0.bundleIdentifier.map(Browsers.bundles.contains) ?? false }
    }

    private func startShell() {
        guard idleCheck == nil else { return }
        if watching, !early.isEmpty { watching = false; showMarginWindow() } // (a link is reason enough to start)
        // Waiting is margin-helper's (it starts this app as a browser opens): with it on and no browser open, quit.
        if watching, !Self.browserRunning(), helperOn, shell.marginWindows == nil, !shown {
            Diagnostics.note("no browser open: Margin.app quits (margin-helper starts it when one opens)")
            return NSApp.terminate(nil)
        }
        if watching, !Self.browserRunning() {
            guard browserLaunch == nil else { return }
            Diagnostics.note("Margin.app is waiting for a browser to open (no shell until then)")
            browserLaunch = NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didLaunchApplicationNotification, object: nil, queue: .main) { [weak self] note in
                let id = (note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication)?.bundleIdentifier
                guard let id, Browsers.bundles.contains(id) else { return }
                MainActor.assumeIsolated {
                    guard let self else { return }
                    if let o = self.browserLaunch { NSWorkspace.shared.notificationCenter.removeObserver(o) }
                    self.browserLaunch = nil
                    self.watching = false
                    Diagnostics.note("\(id) opened: Margin's shell starts")
                    self.startShell()
                }
            }
            return
        }
        watching = false
        if let bundle {
            bundle.watch(shell.link, registration: registration)
            // Replaced while it was starting: no shell at all.
            if bundle.check("at launch") { return }
        }
        // macOS's private calls for the freeze and the host, checked before the shell starts: anything
        // missing or changed turns that part off, with one log line (PrivateCalls.swift).
        shell.checkPrivateCalls()
        StartTrace.mark("its shell starts (links, host engine, apps)")
        shell.start()
        StartTrace.mark("its shell started")
        startUpdates()
        idleCheck = Timer.scheduledTimer(withTimeInterval: Self.idleCheckEvery, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.checkIdle() }
        }
        idleCheck?.tolerance = 5 // (with whatever else wakes the Mac then)
        let web = early
        early = []
        if !web.isEmpty { opens(web) }
    }

    // Margin's own updates (updates/ShellUpdates.swift).
    private func startUpdates() {
        guard !shell.trial, shell.ownUpdates == nil else { return }
        let own = ShellUpdates.forApp(shell)
        own.startsMoved = { [weak self] app in self?.next = app; NSApp.terminate(nil) }
        shell.ownUpdates = own
        own.start()
        startErrorReports()
    }
    private func startErrorReports() {
        guard shell.errors == nil, let address = ErrorReports.address() else { return }
        let errors = ErrorReports(address)
        errors.onAnswer = { [weak shell] in shell?.hostedSettings?.updatesChanged() }
        errors.asks = { [weak shell] in
            guard ShellUpdates.somebodyHere, let window = shell?.windowForNotice else { return false }
            window.push(KeysCore.json(["type": "hostNote", "kind": "error-reports"]))
            return true
        }
        shell.errors = errors
        errors.start()
    }
    private var updates: Updates? { shell.ownUpdates?.updates }

    // Margin never quits by itself once the person has opened it, or while anything is hosted. Started in the
    // background and never opened, it leaves after a minute with no browser open, no copy linked and nothing hosted
    // (IdleQuit.swift: the rule, and its unit checks): a browser starting again starts it again.
    static let idleCheckEvery: TimeInterval = 30
    private var idleCheck: Timer?
    private var idleSince: Date?
    private var startedInBackground = false // no window at launch: --background, a login item, the handler's link start
    private var shown = false // Margin's window has been asked for
    private func checkIdle() {
        // Another build in this one's place: quits, whatever is open (BundleWatch.swift).
        if bundle?.check("the 30 s check") == true { return }
        let state = IdleQuit.State(startedInBackground: startedInBackground,
                                   shown: shown || shell.marginWindows != nil,
                                   hosting: shell.host?.hasHosts == true || shell.host?.hasLeftSafariWindows == true,
                                   linked: !shell.links.isEmpty)
        let (since, quit) = IdleQuit.check(state, browserOpen: Self.browserRunning(), since: idleSince, now: Date())
        idleSince = since
        guard quit else { return }
        // The app its own login item (no helper): back to watching in a fresh process (nothing of the shell kept), so
        // the next browser to open links at once. Otherwise quit (the helper, or the extension asking, starts it again).
        if !helperOn, SMAppService.mainApp.status == .enabled {
            Diagnostics.note("started in the background and never opened; no browser open, no copy linked, nothing hosted for \(Int(IdleQuit.after)) s: Margin.app goes back to waiting for a browser")
            let configuration = NSWorkspace.OpenConfiguration()
            configuration.activates = false
            configuration.addsToRecentItems = false
            configuration.createsNewApplicationInstance = true
            configuration.arguments = ["--background", "--watch"]
            NSWorkspace.shared.openApplication(at: Bundle.main.bundleURL, configuration: configuration) { _, _ in
                DispatchQueue.main.async { NSApp.terminate(nil) }
            }
            idleCheck?.invalidate()
            idleCheck = nil
            return
        }
        Diagnostics.note("started in the background and never opened; no browser open, no copy linked, nothing hosted for \(Int(IdleQuit.after)) s: Margin.app quits (margin-helper, or the extension asking for its link, starts it again)")
        NSApp.terminate(nil)
    }

    // Started by the extension handler for a copy's link (SafariWebExtensionHandler.swift
    // launchApp): it left a note in its container a moment before. Read once and removed.
    static func startedForLink() -> Bool {
        guard let at = linkNoteAt else { return false }
        try? FileManager.default.removeItem(at: linkNote)
        return isFresh(at)
    }
    private static var linkNote: URL {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Containers/\(marginExtensionIdentifier)/Data/Library/Caches/margin-launch")
    }
    private static var linkNoteAt: Date? { (try? FileManager.default.attributesOfItem(atPath: linkNote.path))?[.modificationDate] as? Date }
    private static func isFresh(_ at: Date?) -> Bool { at.map { Date().timeIntervalSince($0) < 15 } == true }

    // Links another app opened, with Margin macOS's default browser (docs/LINK-ROUTING.md): each http(s) address opened by
    // the session, in Margin's window or a small one where the person is (Shell `opens`). Anything else handed to Margin (an
    // HTML file from the Finder) is the browser's Margin's pages are in (Settings › Browser), Safari's if that one is gone.
    // Addresses never logged.
    private var early: [URL] = [] // the links it's started with: AppKit hands them over before anything of its shell is there
    func application(_ application: NSApplication, open urls: [URL]) {
        let web = urls.filter { ["http", "https"].contains($0.scheme?.lowercased() ?? "") }
        let others = urls.filter { !["http", "https"].contains($0.scheme?.lowercased() ?? "") }
        if !others.isEmpty, let browser = DefaultBrowser.forFiles(setting: UserDefaults.standard.string(forKey: DefaultBrowser.key), at: { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) }) {
            NSWorkspace.shared.open(others, withApplicationAt: browser, configuration: NSWorkspace.OpenConfiguration())
            Diagnostics.note("\(others.count) file(s) handed to Margin: opened in \(browser.deletingPathExtension().lastPathComponent)")
        }
        guard !web.isEmpty else { return }
        guard !ending.on else { return wanted(web) }
        guard idleCheck == nil else { return opens(web) }
        early += web
        if browserLaunch != nil { startShell() }
    }
    private func opens(_ web: [URL]) {
        shell.opens(web.map(\.absoluteString)) { [weak self] in self?.showMarginWindow(normal: true) }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if let moveIn, !ending.on { moveIn.show(); return false }
        // Margin's own window: in front, or a new one.
        if ending.on || bundle?.check("opened again") == true { wanted() } else {
            if shell.library.startMark["is"] as? String == "waiting" { shell.beginSetUp(background: false) }
            showMarginWindow()
        }
        return false
    }

    // Its Dock icon's menu, from wherever the person is. (Not as it goes: nothing opens then.)
    func applicationDockMenu(_ sender: NSApplication) -> NSMenu? {
        guard !ending.on, moveIn == nil else { return nil }
        let menu = NSMenu()
        for (title, action) in [("New Window", #selector(dockNewWindow)), ("New Tab", #selector(dockNewTab))] { menu.addItem(withTitle: title, action: action, keyEquivalent: "").target = self }
        return menu
    }
    @objc private func dockNewWindow() { fromDock(.newWindow) }
    @objc private func dockNewTab() { fromDock(.newTab) }
    // (With no window open the one that comes is the new one, its command bar open.)
    private func fromDock(_ action: MarginMenuAction) {
        let had = shell.marginWindows?.controllers.contains { !$0.closeHeld } == true
        showMarginWindow()
        guard let windows = shell.marginWindows else { return }
        if had { windows.perform(action) } else { windows.controllers.last?.opensPalette = true }
    }

    // Opening Margin shows its own window. (`normal`: a link's, never a private one.)
    private var spaces: [String] = [] // the last Margin's windows, as it left them for this one: back with the first
    private func showMarginWindow(normal: Bool = false) {
        shown = true
        guard others.isEmpty else { windowWaits = true; return }
        // (Each only where it changes something: `unhide` puts every window of Margin's in front whether it was hidden or not.)
        if NSApp.activationPolicy() != .regular { NSApp.setActivationPolicy(.regular) }
        if NSApp.isHidden { NSApp.unhide(nil) }
        // (No activation of its own after it: Margin is the active app by then, or its page's app is again. One more took the
        // keys from that app, and the page came back a tenth of a second late.)
        shell.showMarginWindow(normal: normal, spaces: spaces)
        spaces = []
        if shell.startQuietly || !HostDestination.hostsAppsHere { NSApp.activate() }
    }

    // Asked for while it's ending, which takes a while with windows to give back (its Dock icon clicked, a link in another
    // app): this one can't open anything any more. Kept in a note, and Margin starts again as this one is gone.
    private var ending = Ending()
    private func wanted(_ links: [URL] = []) {
        ending.wants(links.map(\.absoluteString))
        Diagnostics.note("asked for while it quits\(links.isEmpty ? "" : " (\(links.count) link(s))"): Margin starts again once it's gone")
    }
    // Another of Margin to start once this one is gone, not the one here: moved to Applications (`startsMoved`).
    private var next: URL?
    // (`then` once macOS has started it, or won't: a quit never waits for more. The new one waits for this one's end: `endOthers`.)
    private func startAgain(_ then: @escaping () -> Void) {
        var over = false
        let once = { if !over { over = true; then() } }
        let configuration = NSWorkspace.OpenConfiguration()
        configuration.addsToRecentItems = false
        configuration.createsNewApplicationInstance = next.map { !UpdatePlace.isRunning($0) } ?? true // (one that's open already comes in front)
        NSWorkspace.shared.openApplication(at: next ?? Bundle.main.bundleURL, configuration: configuration) { _, error in
            DispatchQueue.main.async {
                if let error { Diagnostics.warn("Margin couldn't be started again: \(error.localizedDescription)") }
                once()
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { once() }
    }

    private var relaunching = false
    private var signalled = false // a SIGTERM's quit: an installer's (scripts/app-swap.sh), or a newer Margin's endOthers
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        let windows = shell.marginWindows
        // (Quitting for another build with Margin's window open: that build opens its window: ReopenNote.swift.)
        // (Its own new version is put in place once it's gone, after Restart to Update by the updater's quit: that one opens
        // it then. The moved one's too. After an ordinary quit none is started.)
        let restarts = updates?.restarting == true
        let event = NSAppleEventManager.shared().currentAppleEvent
        // (Or put in its place under it, this Margin thought not to be running, by what asks it to quit now: UpdateSwap `asked`.)
        let under = updates?.takenForGone == true || !restarts && UpdateSwap.asked(event)
        let update = signalled || bundle?.quitting == true || restarts || under || next != nil, window = windows?.controllers.isEmpty == false
        // The menu and the Dock get the same question as the key. Never hold up a
        // logout, a replacement build or a quit the prompt has already approved.
        let systemQuit = event?.eventID == kAEQuitApplication && event?.paramDescriptor(forKeyword: kAEQuitReason) != nil
        if window, !ending.on, !update, !relaunching, !systemQuit, shell.quitsAsked == 0, shell.asksBeforeQuit {
            if shell.quitPrompt == nil { shell.quitKey() }
            return .terminateCancel
        }
        guard ending.asked(update: update, window: window, spaces: shell.spacesOpen) else { return .terminateLater }
        if update, window {
            Diagnostics.note("Margin.app quits for another build with its window open: the next start opens its window")
        }
        let beat = QuitBeat.start()
        // (Its windows and its Desktop, and what it hosts, side by side: the person's Desktop is there at once, whatever an
        // app that asks something first takes.)
        var left = 2
        let done = {
            left -= 1
            guard left == 0 else { return }
            windows?.desktop?.giveBackNow()
            beat.stop()
            self.shell.library.flush() // (what its windows and its apps left as they went)
            // (A new version waits: put in this one's place in the next moments. updates/UpdateSwap.swift.)
            let under = under || self.updates?.takenForGone == true // (said only now)
            if restarts || under || self.updates?.isReady == true { UpdateSwap.leave(version: self.updates?.view["version"] as? String ?? "") }
            // (A build put here some other way, with nothing to start it: this one does, as its window was open.)
            let itself = (self.bundle?.quitting == true || under) && window || under && restarts || self.next != nil
            guard self.ending.startsAgain(told: self.signalled || restarts && !under, itself: itself) else { return NSApp.reply(toApplicationShouldTerminate: true) }
            Task {
                if under { await UpdateSwap.settled(self.bundle?.started) }
                self.startAgain { NSApp.reply(toApplicationShouldTerminate: true) }
            }
        }
        if let windows { windows.quits(then: done) } else { done() }
        shell.stop(then: done)
        return .terminateLater
    }
}
