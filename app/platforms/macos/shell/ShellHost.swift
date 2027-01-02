// The host in the shell (HostEngine.swift): made at launch, from what the private calls' checks passed. A crashed run's
// marker (hosted.json) is seen to at launch: its apps and pages taken back as Margin's (`recover`).
//
// `join`: what the engine and Margin's windows tell each other (what's shown and where, what's on its way in, the Desktop,
// Stage Manager, presses, the covers over an app's buttons). ShellHosted.swift makes the windows and the session.

import AppKit

extension Shell {
    // Application Support/Margin (beside the lasting data's folder), or a harness's own folder.
    var hostMarkerURL: URL {
        let root = options.harness || options.dataRoot != nil ? data.root : DataSets.appRoot.deletingLastPathComponent()
        return root.appendingPathComponent(HostMarker.fileName)
    }

    // The last Margin ended without its quit, and an app it had open runs still (HostEngine `recover` takes it back).
    var lastLeftSomething: Bool {
        guard HostDestination.hostsAppsHere, let left = HostMarker.read(hostMarkerURL), !processLives(left.pid) else { return false }
        return left.leftSomething { pid in
            NSRunningApplication(processIdentifier: pid).flatMap { a in a.isTerminated ? nil : a.bundleIdentifier.map { HostApp(pid: pid, bundleId: $0, launchedAt: launchDate(a)?.timeIntervalSince1970) } }
        }
    }

    func startHost(resolver: PrivateResolver, sky: SkyLight, spaces: SkyLightSpaces) {
        let version = ProcessInfo.processInfo.operatingSystemVersion
        guard HostDestination.hostsApps(version) else {
            return Diagnostics.note("host: apps are hosted on macOS 27 and later only (this is \(version.majorVersion).\(version.minorVersion)): nothing is hosted")
        }
        let hasMarker = FileManager.default.fileExists(atPath: hostMarkerURL.path)
        let calls = HostCalls.check(resolver: resolver, base: privateCalls)
        guard calls.host else {
            return Diagnostics.note("host: its calls didn't pass their check (\(calls.reasons["host"] ?? "not checked")): nothing is hosted")
        }
        let privateHost = HostPrivate(resolver: resolver, availability: calls)
        let system = RealHostSystem(calls: privateHost, sky: sky, spaces: spaces, freezer: freezer, sidebarMenu: { [weak self] in self?.sidebarMenu })
        system.embeddedApp = { [weak self] in self?.appCatalog?.embeddedURL($0) }
        paneActivator = system.activator
        system.screenHeld = { [weak self] in self?.marginWindows?.screenHeld($0) }
        let engine = HostEngine(system: system, marker: hostMarkerURL, observation: RealHostObservation())
        Diagnostics.note("host: every app an ordinary window on Margin's Desktop")
        engine.options.safariBundle = UserDefaults.standard.string(forKey: "MarginHostedSafari") ?? safariIdentifier
        // (Safari with no toolbar of its own: SafariBare.swift. Without Full Disk Access or Accessibility it keeps it.)
        engine.options.safariBareRepair = { _, after in SafariBare.repair(ids: nil, final: after) }
        engine.options.browserArguments = { $0 == GeckoSetup.id ? GeckoSetup.profileArguments() : [] }
        engine.options.safariBareArguments = {
            let put = SafariBare.repairBeforeLaunch()
            let before = put.isEmpty ? "" : "; \(put.count) saved hidden by a pinned Safari before, put back as they were"
            guard UserDefaults.standard.object(forKey: "MarginSafariBare") as? Bool != false else { return (nil, "off: MarginSafariBare is NO" + before) }
            guard SafariAX.trusted else { return (nil, "Accessibility isn't on, so its windows' toolbars can't be made again" + before) }
            // DEV-HOOK: the on-screen check with no Full Disk Access for Margin: Safari's preferences read from a copy
            // (`MarginDevSafariPreferences`, a property list's path), only while MarginDevHooks is YES.
            if UserDefaults.standard.bool(forKey: "MarginDevHooks"), let path = UserDefaults.standard.string(forKey: "MarginDevSafariPreferences"), // DEV-HOOK
               let saved = NSDictionary(contentsOfFile: path) as? [String: Any] { // DEV-HOOK
                let list = SafariBare.arguments(saved: saved, profiles: []) // DEV-HOOK
                return (list, "dev hook: \(list.count / 2) toolbar configurations from a copy of Safari's preferences") // DEV-HOOK
            } // DEV-HOOK
            let pinned = SafariBare.arguments()
            return (pinned.arguments, pinned.why + before)
        }
        // Settings › Apps, "Hide apps from the Dock when Margin opens them" (on unless turned off in Margin's window:
        // its settings, kept in the library's set), asked at each start of an app.
        engine.hidesFromDock = { [weak self] in
            let own = self?.hostedSettings?.drawnSettings ?? SettingsKeeper.appDefaults.read()
            return own[HostEngine.hideFromDockKey] as? Bool != false
        }
        // (The recovery's run kept while it runs: the browser made ready at launch and the link's messages to Safari wait
        // for it, HostEngine `recovery`, SafariDispatch `recovering`.)
        if hasMarker {
            engine.recovery = Task { [weak engine] in
                await engine?.recover()
                engine?.recovery = nil
            }
            if !options.harness { SafariDispatch.recovering = { [weak engine] in engine?.recovery != nil } }
        }
        engine.onEvent = { event in Diagnostics.note("host: event \(event)") }
        host = engine
        if let windows = marginWindows { join(engine, windows) }
        if let session = hosted { wire(engine, to: session); prepareBrowserOnce() } // (Margin's window was opened first)
        Diagnostics.note("host: on: apps are hosted in Margin's page area")
    }

    // The engine and Margin's windows, whichever is there first: opened by hand its window is, started in the background (a
    // browser opened) the engine. Whose app is in front, and what the base stays over.
    func join(_ engine: HostEngine, _ windows: MarginWindows) {
        guard windows.options.onDesktop else { return }
        let desktop = windows.desktop // (none in a harness: the Dock, the menu bar and the Desktops there are the person's)
        desktop?.ours = { [weak engine] pid in pid == ProcessInfo.processInfo.processIdentifier || engine?.pids.contains(pid) == true && engine?.isLent(pid) != true }
        engine.personsTurn = { [weak desktop] in desktop?.front(NSWorkspace.shared.frontmostApplication) }
        OpensOver.invites = { [weak engine] in engine?.invites($0) }
        OpensOver.fronts = { [weak engine] in engine?.sys.allFront(pid: $0) == true }
        OpensOver.there = { [weak engine] in engine?.personsTurn?() }
        // (Started with another app staying the front one, nothing says so: Margin's panel lay over that app's windows, 2026-12-31.)
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak engine] in MainActor.assumeIsolated { engine?.personsTurn?() } }
        windows.heldWindows = { [weak engine] in engine?.heldWindows ?? [] }
        desktop?.home = { [weak windows] in windows?.front?.window.screen.map { ScreenGeometry.appKitRect($0.frame) } }
        windows.secondWindows = { [weak engine] in engine?.seconds ?? [] }
        windows.smallWindows = { [weak engine] in engine?.small ?? [] }
        windows.standsWith = { [weak engine] n in engine?.standsWith(n) }
        windows.isDragged = { [weak engine] in engine?.following == true }
        windows.windowKeepsSize = { [weak engine] n in engine?.keepsSize(n) == true }
        engine.letsThrough = { [weak windows] rects in for c in windows?.controllers ?? [] { c.letThrough(rects) } }
        desktop?.changed = { [weak self, weak windows] in
            for c in windows?.controllers ?? [] { c.settle(); c.sayFront() }
            self?.updateHostedKeys()
        }
        engine.stays = { [weak engine, weak desktop, weak windows] in
            guard let engine, let desktop else { return }
            desktop.stage.update(engine.marked, base: engine.marginWindow != 0 ? engine.marginWindow : windows?.front?.window.windowNumber)
            desktop.swipe?.listen(engine.hearsSwipes, on: desktop.home() ?? .null, keys: { let b = engine.besides; return DesktopKey.now(left: b.left, right: b.right) }())
        }
        if let desktop {
            let ties = desktop.stage.ties
            desktop.swipe = SwipeTap(begins: { ties.tie() }, heard: { [weak engine, weak desktop] begun, givenUp in
                DispatchQueue.main.async { MainActor.assumeIsolated { if begun { desktop?.nearDock() }; begun ? engine?.swipeBegan() : engine?.swipeEnded(givenUp: givenUp) } }
            }, said: { line in DispatchQueue.main.async { MainActor.assumeIsolated { Diagnostics.note(line) } } })
            windows.hearsRow()
        }
        engine.overview = { [weak windows] in windows?.isHeld == true }
        engine.landing = { [weak windows] in windows?.isLanding == true }
        windows.landed = { [weak engine] in engine?.landed() != false }
        windows.hasLanded = { [weak engine] in engine?.look() }
        windows.overviewOver = { [weak engine] in engine?.overviewOver() }
        // (Those of the Desktop in use: another one's panes stay as they were left.)
        engine.fills = { [weak windows, weak engine] in for c in windows?.controllers ?? [] where c.desk == engine?.desk { c.empty($0) } }
        engine.fulls = { [weak windows, weak engine] in for c in windows?.controllers ?? [] where c.desk == engine?.desk { c.full($0) } }
        engine.pageRadius = { [weak windows] in // (its lower corners; the upper ones are square under Margin's toolbar)
            guard let r = windows?.front?.layout?.radii, r.count == 4 else { return 0 }
            return CGFloat(min(r[2], r[3]))
        }
        engine.cardRoom = { [weak windows] in windows?.front?.cardRoom($0) ?? $0 }
        engine.comesBack = { [weak self] bundle, late in await self?.hosted?.appComesBack(bundle, late: late) ?? false }
        engine.itemIn = { [weak self] host in
            guard let session = self?.hosted else { return nil }
            let open = session.open, layout = session.layout
            // (The one picked, before it's there: the one before has its own windows away by then.)
            if let its = session.requested.values.first(where: { open[$0]?.host == host }) { return its }
            for (window, item) in session.shown { if let its = (layout[window]?.items ?? [item]).first(where: { open[$0]?.host == host }) { return its } }
            return nil
        }
        engine.itemOpen = { [weak self] item in self?.hosted.map { $0.open[item] != nil } ?? true }
        engine.onTurn = { [weak self] id in if let w = self?.marginWindows?.front { self?.hosted?.pressedHost(id, in: w, fronted: true) } }
        engine.inUse = { [weak windows, weak engine] in windows?.front.map { $0.window.windowNumber == engine?.marginWindow } ?? true }
        engine.turnsTo = { [weak self] id in if let w = self?.marginWindows?.front { self?.hosted?.pressedHost(id, in: w) } }
        engine.turnsOut = { [weak windows] in windows.flatMap { w in w.front.map { w.turns(from: $0) } } ?? false }
        engine.askedFor = { [weak self] in Set(self?.hosted?.requested.values.map { $0 } ?? []) }
        engine.expects = { [weak windows] in windows?.front?.expect($0); windows?.leaving?.expect($0) } // (the one still in view too: its hole is the one the new app comes under)
        engine.coming = { [weak windows] c in for w in windows?.controllers ?? [] where c == .no || w === windows?.front { w.coming(c) } } // (over: told whichever it began in, another one in use by now)
        engine.opened = { [weak windows] in windows?.front?.appOpened() }
        engine.restack = { [weak windows] in for c in windows?.controllers ?? [] { c.settle() } }
        engine.repiled = { [weak windows] in for c in windows?.controllers ?? [] { c.repiled() } }
        engine.clear = { [weak desktop] in desktop?.clear ?? true }
        engine.moving = { [weak windows] n, frame in for c in windows?.controllers ?? [] { c.windowGoes(n, to: frame) } }
        engine.going = { [weak windows] list in for c in windows?.controllers ?? [] { c.windowsGo(list) } }
        engine.moved = { [weak windows] n in for c in windows?.controllers ?? [] { c.windowWent(n) } }
        engine.covers = { [weak windows] n, color, part in for c in windows?.controllers ?? [] { c.coverPage(n, color, part) } }
        engine.widens = { [weak windows] needs in for c in windows?.controllers ?? [] { c.setPaneOpens(needs) } }
        engine.boundsChanged = { [weak windows] n in for c in windows?.controllers ?? [] { c.windowMoved(n) } }
        engine.readsButtons = { [weak windows] n in for c in windows?.controllers ?? [] { c.refreshWindowControls(anew: n) } }
        engine.buttonsRead = { [weak windows] n, pid, listed, size in for c in windows?.controllers ?? [] { c.knowButtons(n, pid: pid, listed, size: size) } }
        engine.hasWindow = { [weak desktop] in desktop?.stage.again($0) }
        // (The one of the window what's shown is in: the person can be on the way to another.)
        engine.ownDesktop = { [weak windows, weak engine] in
            guard let own = windows?.own else { return 0 }
            return engine.flatMap { own.all[$0.desk] } ?? (own.id == 0 ? own.heading : own.id)
        }
        engine.ownDesktops = { [weak windows] in windows?.own?.all ?? [:] }
        engine.inUseThere = { [weak windows] n in if let c = windows?.controllers.first(where: { $0.window.windowNumber == n }), windows?.front !== c { windows?.uses(c) } }
        engine.deskInUse = { [weak windows] in windows?.own?.at ?? 0 }
        engine.turnedThere = { [weak windows] in windows?.front?.returnKeys(looks: [0.03, 0.15, 0.5]) }
        windows.spaceShown = { [weak engine] in engine?.spaceShown() }
        windows.clearsDesktop = { [weak engine] n, next in engine?.clears(n, to: next) }
        windows.own?.came = { [weak engine] in engine?.stayHere() }
        windows.own?.lost = { [weak engine] in engine?.letGoOfDesktop() }
        // (With what the last run left, whichever read it: this one's own recovery may be through with its record by now.)
        let left = windows.own?.held() ?? []
        windows.own?.held = { [weak engine] in left.union(engine?.itsApps ?? []) }
        engine.stayHere() // (there before the engine)
        engine.goesFull = { FullAtStart.goes($0, UserDefaults.standard.dictionary(forKey: FullAtStart.key)?[$0] as? Int) }
        engine.wentFull = { bundle, full in
            var all = UserDefaults.standard.dictionary(forKey: FullAtStart.key) ?? [:]
            let before = all[bundle] as? Int, now = FullAtStart.after(before, full: full)
            guard now != before else { return }
            all[bundle] = now
            UserDefaults.standard.set(all, forKey: FullAtStart.key)
        }
        engine.veilNears = { [weak windows] in windows?.veilNears() }
        engine.veilChanged = { [weak windows] v in windows?.veil(v) }
        engine.homeDesktop = { [weak windows] in windows?.own?.homeNow ?? 0 }
        engine.comesHomeWith = { [weak windows] in _ = windows?.own?.show(own: true) }
        engine.goesHomeWith = { [weak windows] in _ = windows?.own?.show(own: false) }
        windows.onAppStarts = { [weak engine] in engine?.outsideStarts($0) }
        desktop?.stays = { [weak engine] in if let engine { engine.onSpace(here: $0 && !engine.desktopAway) } }
        desktop?.beforeDock = { [weak engine] in await engine?.madeMain() }
        desktop?.floats = { [weak windows] shown, small in for c in windows?.controllers ?? [] { c.floats(shown: shown, small: small) } }
        engine.smallChanged = { [weak desktop] in desktop?.smallChanged() }
        engine.toolbarsMade = { [weak windows] in windows?.quickBars.readsAgain() }
        desktop?.small = { [weak engine] in engine.map { $0.quickComes || !$0.quickWindows.isEmpty } ?? false }
        desktop?.barChanged = { [weak windows] in
            for c in windows?.controllers ?? [] { c.coverBar(slowly: true) }
            windows?.paneSceneChanged() // (a press under the bar is the bar's)
        }
        desktop?.ownDesktop = { [weak windows] in (windows?.own?.id ?? 0) != 0 }
        desktop?.menuBar.refused = { [weak windows] in for c in windows?.controllers ?? [] { c.barRefused() } }
        desktop?.clearsBar = { [weak engine] in engine?.clearsBar() }
        desktop?.tracking = { [weak windows] in (windows?.menusTracking ?? 0) > 0 }
        desktop?.takeFront = { [weak windows] in
            if windows?.controllers.first.map({ windows?.takeFront($0.panel.windowNumber) == true }) != true { NSApp.activate() }
        }
        desktop?.keysBack = { [weak windows] in windows?.front?.returnKeys() }
        desktop?.displaysChanged = { [weak engine] in engine?.displaysChanged() }
        desktop?.raiseShown = { [weak engine] in engine?.raiseShown() }
        desktop?.atFilm = { [weak engine] in engine?.atFilm == true }
        desktop?.comeBack = { [weak engine] in engine?.comeBack() }
        windows.hideHeld = { [weak engine] in await engine?.hideAll() }
        windows.showHeld = { [weak engine] in await engine?.showAll() }
        engine.goesToo = { [weak windows] in windows?.hide() }
        engine.unhides = { NSApp.unhideWithoutActivation() }
        desktop?.heldFront = { [weak engine] in
            guard let engine else { return false }
            return (engine.hidden ? engine.goAway : engine.pids).contains { engine.isFront($0) }
        }
        desktop?.bringsFront = { [weak engine] in engine?.bringsFront == true }
        desktop?.marginFront = { [weak engine] in engine?.isFront(ProcessInfo.processInfo.processIdentifier) == true }
        desktop?.turnOn = { [weak engine] in engine?.turnOn(from: $0) }
    }

    // Quitting: every hosted app out of full screen and quit, then the rest of the stop. Never longer than
    // `hostQuitAtMost`: past it Margin quits anyway, what isn't given back yet left in the marker for the next launch's
    // recovery (2026-11-26: the quit hung until Margin was force quit, which leaves the same and says nothing).
    static let hostQuitAtMost = 20.0
    func stopHost(_ then: @escaping () -> Void) {
        guard let host else { return then() }
        hostQuitting = true
        hosted?.marginQuits() // (the core's waits for its copies bounded by quitWait from now: docs/LINK-RESILIENCE.md)
        var over = false
        let finish = {
            guard !over else { return }
            over = true
            then()
        }
        // (The apps as the person chose: the prompt's boxes, else Settings' "When Margin quits".)
        let plan = quitPlanNow()
        Task {
            await host.quitAll(keeping: plan.keeping, alsoQuitting: plan.alsoQuitting)
            finish()
        }
        // (Not a Timer: quitting, AppKit runs the run loop in its modal panel mode, where one never fires.)
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.hostQuitAtMost) {
            MainActor.assumeIsolated {
                guard !over else { return }
                Diagnostics.warn("host: quit: not over within \(Int(Self.hostQuitAtMost)) s (\(host.underWayLine ?? "no operation under way")): Margin quits anyway, what's left in the marker for the next launch")
                host.saveMarker(quitAsked: true, cutShort: true)
                finish()
            }
        }
    }
}
