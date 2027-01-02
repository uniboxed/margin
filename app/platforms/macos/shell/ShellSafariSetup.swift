// Set Up's steps in Safari's settings: what to press said beside them (StepCard.swift), the ones Margin can set itself set
// there as their button is pressed (SafariSetup.swift), and Margin in front again by itself once it's done.

import AppKit

extension Shell {
    var safariPid: pid_t? { NSRunningApplication.runningApplications(withBundleIdentifier: safariIdentifier).first { !$0.isTerminated }?.processIdentifier }

    // Its Extensions, for whatever Margin still needs there.
    func safariExtensions() {
        let sites = Self.allSites(UserDefaults.standard.dictionary(forKey: Self.allSitesKey) as? [String: Bool] ?? [:], in: pageChoice["profile"] as? String)
        // (A copy of its linked is on, whatever macOS says.)
        func isOn() -> Bool { safariExtensionOn == true || links.values.contains { $0.connection.isUp && $0.connection.hello.browser == "safari" } }
        let on = isOn()
        cardFixes?.fix("off")
        guard !on || !sites else { return }
        var asked = 0.0
        stepCard.show(.extensions(on: on), met: { [weak self] in
            guard let self else { return true }
            let now = ProcessInfo.processInfo.systemUptime
            if now - asked > 1 {
                asked = now
                CardFixes.safariExtension { [weak self] in self?.safariExtensionOn = $0 }
            }
            return isOn() && Self.allSites(UserDefaults.standard.dictionary(forKey: Self.allSitesKey) as? [String: Bool] ?? [:], in: self.pageChoice["profile"] as? String)
        }, done: { [weak self] in self?.backToSetUp(from: safariIdentifier) })
    }

    // Margin in front again, looked at until it is: a new person's first step was done, and Safari's settings stayed there over
    // it (a Mac that never had Margin, 2026-12-31). Hidden, or the person gone on to another app meanwhile: left so.
    // While Safari's settings are on its Extensions the window server takes no such ask from an app without Accessibility
    // (error -13066, the same app let in front with them closed). Margin opens itself then, as its Dock icon's click does.
    // The app the step was in goes out of sight then, if Margin opened it for that (`OpensOver.leaves`).
    func backToSetUp(from app: String) {
        hostedSettings?.readBrowserSetup()
        func front() -> pid_t? { NSWorkspace.shared.frontmostApplication?.processIdentifier }
        let own = ProcessInfo.processInfo.processIdentifier, was = front()
        Task { [weak self] in
            defer { if !NSApp.isHidden { OpensOver.leaves(app) } }
            for ask in 0..<4 {
                guard let self, !NSApp.isHidden, front() == was || ask == 0, front() != own else { return }
                let window = marginWindows?.front?.window.windowNumber
                let taken = window.map { self.host?.comesBack($0, all: ask % 2 == 1) == true } == true, opens = !taken && !SafariAX.trusted
                if opens { opensItself() } else if !taken { hosted?.activateMargin() }
                for _ in 0..<(opens ? 30 : 8) where front() != own { try? await Task.sleep(nanoseconds: 50_000_000) }
            }
            if front() != own { Diagnostics.warn("browser: a step in another app done, and Margin isn't in front") }
        }
    }
    private func opensItself() {
        guard !options.harness, !PrivateCalls.inTests else { return }
        let how = NSWorkspace.OpenConfiguration()
        how.addsToRecentItems = false
        Diagnostics.note("browser: a step in another app done: Margin opens itself, as its Dock icon does")
        NSWorkspace.shared.openApplication(at: Bundle.main.bundleURL, configuration: how) { _, error in
            if let error { Diagnostics.warn("browser: Margin couldn't open itself (\((error as NSError).code))") }
        }
    }

    // One of the settings that suit Margin (`Wish`): set in Safari's settings, in front for as long as that takes. Not set (no
    // permission yet, another Safari than Margin knows): they stay there with what to press beside them, and it's looked at
    // until the person has.
    func safariSets(_ wish: SafariSetup.Wish) {
        guard !options.harness, !PrivateCalls.inTests, browserStages["safari"] != "setting" else { return }
        browserStages["safari"] = "setting"
        SafariSetup.turn += 1
        let turn = SafariSetup.turn
        hostedSettings?.readBrowserSetup()
        // (Safari's settings come up on its Extensions, the one pane an app can ask for, and Safari goes to that one again once
        // it has heard of it: another chosen before that was gone at once, 2026-12-31.)
        var opened = false
        Task { [cardFixes] in
            await cardFixes?.showsSafari(CardFixes.extensions)
            opened = true
        }
        Task { [weak self] in
            let ax = SafariSetupAX(), t0 = ProcessInfo.processInfo.systemUptime
            func waited() -> Double { ProcessInfo.processInfo.systemUptime - t0 }
            var set = false, tries = 0, why = "its settings didn't come in front"
            while waited() < 15, tries < 3, SafariAX.trusted {
                if opened || waited() > 5, let pid = self?.safariPid, NSWorkspace.shared.frontmostApplication?.processIdentifier == pid, await ax.isOpen(pid) {
                    why = await ax.sets(wish, pid)
                    set = why.isEmpty
                    if set { break }
                    tries += 1
                }
                try? await Task.sleep(nanoseconds: 100_000_000)
            }
            guard let self, turn == SafariSetup.turn else { return }
            Diagnostics.note("browser: Safari: \(wish.rawValue) \(set ? "set" : "not set by Margin (\(why)): left to the person") after \(Int(waited() * 1000)) ms")
            if !set { set = await self.safariByHand(wish, ax) } else { try? await Task.sleep(nanoseconds: 600_000_000) } // (seen as it is now)
            guard turn == SafariSetup.turn else { return } // (pressed again meanwhile)
            self.browserStages["safari"] = nil
            if set {
                SafariSetup.note(wish)
                if let pid = self.safariPid { await ax.closes(pid) }
                self.backToSetUp(from: safariIdentifier)
            } else { self.hostedSettings?.readBrowserSetup() }
        }
    }
    private func safariByHand(_ wish: SafariSetup.Wish, _ ax: SafariSetupAX) async -> Bool {
        browserStages["safari"] = "byHand"
        hostedSettings?.readBrowserSetup()
        var met = false
        stepCard.show(.byHand(wish), met: { met }, done: {})
        let t0 = ProcessInfo.processInfo.systemUptime
        while ProcessInfo.processInfo.systemUptime - t0 < 300, browserStages["safari"] == "byHand", let pid = safariPid {
            let read = await ax.reads(wish, pid)
            if read == true || read == nil && SafariSetup.has(wish) { met = true; return true }
            try? await Task.sleep(nanoseconds: 500_000_000)
        }
        return false
    }
}

extension StepCard.Words {
    static func extensions(on: Bool) -> Self {
        let steps = (on ? ["Choose Margin."] : ["Tick the box beside Margin.", "Press “Use for New Windows and Tabs”."])
            + ["Press “Edit Websites…”, and allow Margin on every website."]
        return .init(beside: safariIdentifier, title: on ? "Allow Margin on every website" : "Turn on Margin in Safari", name: nil,
                     lines: steps.enumerated().map { "\($0 + 1). \($1)" }, note: "Margin lists your tabs with this, and keeps them on your Mac. It comes back by itself.")
    }
    static func byHand(_ wish: SafariSetup.Wish) -> Self {
        .init(beside: safariIdentifier, title: wish == .compact ? "Use Compact tabs" : "Open new tabs with Margin", name: nil,
              lines: wish == .compact ? ["1. Open Tabs.", "2. Choose Compact."]
                  : ["1. Open General.", "2. Choose Margin beside “New windows open with”.", "3. Choose it beside “New tabs open with” too."],
              note: "Margin comes back by itself.")
    }
}
