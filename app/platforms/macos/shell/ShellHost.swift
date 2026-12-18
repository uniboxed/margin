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
        let hasMarker = FileManager.default.fileExists(atPath: hostMarkerURL.path)
        let calls = HostCalls.check(resolver: resolver, base: privateCalls)
        guard calls.host else {
            return Diagnostics.note("host: its calls didn't pass their check (\(calls.reasons["host"] ?? "not checked")): nothing is hosted")
        }
        // (`defaults write com.unibox.margin MarginPanesActive -bool NO`: a split's other panes never kept active, only the
        // focused one draws active, as before; a crashed run's kept apps are still let go.)
        let keepsActive = UserDefaults.standard.object(forKey: "MarginPanesActive") as? Bool != false
        if calls.panesActive, !keepsActive { Diagnostics.note("panes active: off (MarginPanesActive is NO): only a split's focused pane draws active") }
        let privateHost = HostPrivate(resolver: resolver, availability: calls)
        let system = RealHostSystem(calls: privateHost, sky: sky, spaces: spaces, slots: SkyLightSlots(sky: sky),
                                    freezer: freezer, sidebarMenu: { [weak self] in self?.sidebarMenu }, keepsActive: keepsActive)
        if let enabled = options.devHooksOn { // DEV-HOOK
            system.fixtureKeepsWindows = { enabled() ? DevHooks.fixtureKeepsWindows($0) : nil }
        }
        system.embeddedApp = { [weak self] in self?.appCatalog?.embeddedURL($0) }
        system.screenHeld = { [weak self] on in self?.marginWindows?.screenHeld(on) }
        let engine = HostEngine(system: system, marker: hostMarkerURL, observation: RealHostObservation())
        if system.usesProcessPlacement {
            engine.options.processPlacement = true
            engine.options.tiles = false
            engine.options.directTiles = system.directTilesAvailable
            if engine.options.directTiles, let calls = singleSpaceCalls {
                engine.groupOperations = FullScreenGroup.operations(calls, host: privateHost) { [weak self] shell in
                    self?.marginWindows?.controllers.first { $0.window.windowNumber == shell }?.panelScene
                }
                // (Apps that left the Dock's tile, per version: the old way for them at once. Provisional, until the
                // hosting core's routes keep it: decisions/2026-12-17-dock-tile-admission.md.)
                engine.dockDeclinedKnown = UserDefaults.standard.dictionary(forKey: "MarginDockDeclined") as? [String: String] ?? [:]
                engine.rememberDockDecline = { bundle, version in
                    var known = UserDefaults.standard.dictionary(forKey: "MarginDockDeclined") as? [String: String] ?? [:]
                    known[bundle] = version
                    UserDefaults.standard.set(known, forKey: "MarginDockDeclined")
                }
                Diagnostics.note("host: single-Space placement selected\(engine.groupOperations?.dockTile != nil ? ", fresh documents admitted by the Dock's add-tile" : "")")
            }
            if engine.options.directTiles && ProcessInfo.processInfo.environment["MARGIN_OBSERVE_PRESENTATIONS"] == "1" {
                engine.presentations = HostPresentations.Window()
            }
            Diagnostics.note("host: owned launches, direct full-screen tiles \(engine.options.directTiles ? "available" : "unavailable"), process placement for ordinary windows")
        }
        engine.options.safariBundle = UserDefaults.standard.string(forKey: "MarginHostedSafari") ?? safariIdentifier
        engine.options.safariScalingOffSince = SafariScaling.offSince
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
        // (`defaults write com.unibox.margin MarginTiles -bool NO`: no tiles, every hosted window a plain member of Margin's
        // Space, sized as it's shown: the screen suite's `--members` measures that route beside the tiles'.)
        if UserDefaults.standard.object(forKey: "MarginTiles") as? Bool == false {
            engine.options.tiles = false
            engine.options.directTiles = false
            Diagnostics.note("host: tiles off (MarginTiles is NO): hosted windows are plain members of Margin's Space")
        }
        // (No marker: a clean quit before. On 27.3 the leftover full-screen Spaces macOS kept are still swept.)
        if hasMarker { Task { await engine.recover() } } else { Task { await engine.sweepAtLaunch() } }
        engine.onEvent = { event in Diagnostics.note("host: event \(event)") }
        host = engine
        if let session = hosted { wire(engine, to: session); prepareBrowserOnce() } // (Margin's window was opened first)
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
        Task {
            await host.quitAll()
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
