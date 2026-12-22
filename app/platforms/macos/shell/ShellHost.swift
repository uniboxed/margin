// The host in the shell (HostEngine.swift): made at launch, from what the private calls' checks passed. A crashed
// run's marker (hosted.json) is cleaned up at launch: its apps out of full screen and quit.
//
// What the shell still wires once Margin's own window drives it (docs/MARGIN-APP.md phase 2): `open` with the
// window's page area, Margin's window number and its full-screen Space; `requestSafariWindow` to the extension's
// `newWindow` request for a profile; `safariFullScreen` to its `setWindowState`; `closeSafariWindow` to its
// `closeWindow`; `poll` on the shell's poll.

import AppKit

extension Shell {
    // Application Support/Margin (beside the lasting data's folder), or a harness's own folder.
    var hostMarkerURL: URL {
        let root = options.harness || options.dataRoot != nil ? data.root : DataSets.appRoot.deletingLastPathComponent()
        return root.appendingPathComponent(HostMarker.fileName)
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
        // (`defaults write com.unibox.margin MarginPanesActive -bool NO`: a split's other panes never kept active, only the
        // focused one draws active, as before; a crashed run's kept apps are still let go.)
        let keepsActive = UserDefaults.standard.object(forKey: "MarginPanesActive") as? Bool != false
        if calls.panesActive, !PaneRecords.keepsPanes {
            Diagnostics.note("panes active: off with this macOS's event records (0x\(String(PaneRecords.length, radix: 16)) bytes): only a split's focused pane draws active; the front app still changed with no window raised")
        }
        if calls.panesActive, !keepsActive { Diagnostics.note("panes active: off (MarginPanesActive is NO): only a split's focused pane draws active") }
        let privateHost = HostPrivate(resolver: resolver, availability: calls)
        let system = RealHostSystem(calls: privateHost, sky: sky, spaces: spaces, slots: SkyLightSlots(sky: sky),
                                    freezer: freezer, sidebarMenu: { [weak self] in self?.sidebarMenu }, keepsActive: keepsActive)
        if let enabled = options.devHooksOn { // DEV-HOOK
            system.fixtureKeepsWindows = { enabled() ? DevHooks.fixtureKeepsWindows($0) : nil }
        }
        system.embeddedApp = { [weak self] in self?.appCatalog?.embeddedURL($0) }
        // (The Dock's exit of a leftover holding only placeholder tiles, under the screen's cover: DockTiles.swift `DockExit`.)
        system.leftoverExit = DockExit(resolver)
        system.screenHeld = { [weak self] on in self?.marginWindows?.screenHeld(on) }
        let engine = HostEngine(system: system, marker: hostMarkerURL, observation: RealHostObservation())
        engine.options.directTiles = system.directTilesAvailable
        if engine.options.directTiles, let calls = singleSpaceCalls {
            engine.groupOperations = FullScreenGroup.operations(calls, host: privateHost) { [weak self] shell in
                self?.marginWindows?.controllers.first { $0.window.windowNumber == shell }?.panelScene
            }
            Diagnostics.note("host: single-Space placement selected\(engine.groupOperations?.dockTile != nil ? ", every full-screen document admitted by the Dock's add-tile" : ", the full-screen ask (no Dock add-tile on this build)")")
        }
        if engine.options.directTiles && ProcessInfo.processInfo.environment["MARGIN_OBSERVE_PRESENTATIONS"] == "1" {
            engine.presentations = HostPresentations.Window()
        }
        Diagnostics.note("host: owned launches, direct full-screen tiles \(engine.options.directTiles ? "available" : "unavailable"), process placement for ordinary windows")
        engine.options.safariBundle = UserDefaults.standard.string(forKey: "MarginHostedSafari") ?? safariIdentifier
        // Safari with no toolbar at all in its windows (SafariBare.swift): its toolbar configurations pinned hidden at each
        // start of Safari, read from its own files (Full Disk Access), its windows' toolbars made again by Accessibility.
        // Without either, as before (`defaults write com.unibox.margin MarginSafariBare -bool NO`: as before too).
        // (Its saved toolbars put back only while the pin's marker is there, only to the person's own values; its ids
        // the marker's, `final` once the pinned Safari is gone. SafariBare `repair`.)
        engine.options.safariBareRepair = { _, after in SafariBare.repair(ids: nil, final: after) }
        engine.options.safariBareArguments = {
            // (What a pinned Safari saved hidden before put back first, whatever the flag: a pin of an earlier run's.)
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
        engine.pageToolbarEnabled = { [weak self] in
            let own = self?.hostedSettings?.drawnSettings ?? SettingsKeeper.appDefaults.read()
            return own["pageToolbar"] as? Bool == true
        }
        engine.hidesFromDock = { [weak self] in
            let own = self?.hostedSettings?.drawnSettings ?? SettingsKeeper.appDefaults.read()
            return own[HostEngine.hideFromDockKey] as? Bool != false
        }
        // (`defaults write com.unibox.margin MarginTiles -bool NO`: no single-Space group, the screen suite's `--members`.)
        if UserDefaults.standard.object(forKey: "MarginTiles") as? Bool == false {
            engine.options.directTiles = false
            Diagnostics.note("host: tiles off (MarginTiles is NO): direct full-screen tiles off")
        }
        // (No marker: a clean quit before. The leftover full-screen Spaces macOS kept are still swept.)
        // (The recovery's run kept while it runs: the browser made ready at launch and the link's messages to Safari wait
        // for it, HostEngine `recovery`, SafariDispatch `recovering`.)
        if hasMarker {
            engine.recovery = Task { [weak engine] in
                await engine?.recover()
                engine?.recovery = nil
            }
            if !options.harness { SafariDispatch.recovering = { [weak engine] in engine?.recovery != nil } }
        } else { Task { await engine.sweepAtLaunch() } }
        engine.onEvent = { event in Diagnostics.note("host: event \(event)") }
        host = engine
        if let session = hosted { wire(engine, to: session); prepareBrowserOnce() } // (Margin's window was opened first)
        // (Margin's window in full screen before the engine started: its leftovers looked at now, after the launch's sweep.)
        for c in marginWindows?.controllers ?? [] where c.isFullScreen { exitLeftovers(c) }
        Diagnostics.note("host: on: apps are hosted in Margin's page area")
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
            await host.retireGroupWindow()
            finish()
        }
        // (Not a Timer: quitting, AppKit runs the run loop in its modal panel mode, where one never fires.)
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.hostQuitAtMost) {
            MainActor.assumeIsolated {
                guard !over else { return }
                Diagnostics.warn("host: quit: not over within \(Int(Self.hostQuitAtMost)) s (\(host.underWayLine ?? "no operation under way")): Margin quits anyway, what's left in the marker for the next launch")
                finish()
            }
        }
    }
}
