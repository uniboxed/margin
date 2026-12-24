// A Chrome or Edge page: each web item's is a window of its own, a popup its browser's copy makes round the item's tab
// (margin-core `item_popups`, as on Windows): a title bar, no tabs and no address field (read on macOS 27.3, 2026-12-23), so
// it lies over the page area as a page of Safari's does, its title bar under Margin's toolbar.
//
// - The browser is a run of Margin's own, started with no window and no Dock icon. The person's own, open already, is left
//   alone. It runs on when its last page closes, and quits with Margin.
// - A window is asked of its copy, one at a time: it's the one that wasn't there before.

import AppKit

extension HostEngine {
    enum BrowserStart { case on(HostApp), failed(HostStep, String) }
    // What's above the page in a popup of Chromium's: its title bar alone, its buttons in the middle of it (else as high as
    // macOS makes one for Margin).
    private func titleBar(_ ax: HostAX, _ pid: pid_t, _ window: Int) async -> CGFloat {
        let button = await ax.titleButtons(pid: pid, window: window)?.first
        if let button, case let high = 2 * button.midY, (20...40).contains(high) { return high.rounded() }
        return NSWindow.frameRect(forContentRect: .zero, styleMask: .titled).height
    }

    private func runs(_ bundle: String) -> HostApp? { sys.running(bundleId: bundle).first { sys.processRuns(pid: $0.pid) } }

    // The browser, started if it isn't running. One start, however many wait for it.
    func browserOn(_ bundle: String) async -> BrowserStart {
        if let under = browserStarts[bundle] { return await under.value }
        let start = Task { let end = await startBrowser(bundle); browserStarts[bundle] = nil; return end }
        browserStarts[bundle] = start
        return await start.value
    }
    private func startBrowser(_ bundle: String) async -> BrowserStart {
        let t0 = sys.now()
        guard sys.trusted else { return .failed(.window, "Accessibility is off for Margin.") }
        await recovered()
        await closing[bundle]?.value
        // (One that ended is still listed for a moment.)
        while !sys.running(bundleId: bundle).isEmpty, runs(bundle) == nil, sys.now() - t0 < 3 { await sys.sleep(options.every) }
        if let app = runs(bundle) {
            return launched[app.pid]?.identifies(app) == true ? .on(app) : .failed(.outside, "\(bundle) is already open outside Margin. Its windows were left in place.")
        }
        guard !quitting else { return .failed(given.step, given.why) }
        let t1 = sys.now()
        let arguments = options.chromiumArguments + options.squareArguments
        let asked = hidesFromDock() ? sys.launchDockless(bundleId: bundle, arguments: arguments, hidden: false) : sys.launchDocked(bundleId: bundle, arguments: arguments, hidden: false)
        guard asked else { return .failed(.launch, "couldn't be started") }
        var found: HostApp?
        while found == nil, sys.now() - t1 < options.launchWait { // (Margin quitting too: it's quit with the rest)
            found = runs(bundle)
            if found == nil { await sys.sleep(0.005) }
        }
        guard let app = found else { return .failed(.launch, "didn't start within \(Int(options.launchWait)) s") }
        launched[app.pid] = app
        saveMarker()
        staysHere(app)
        note("\(bundle) started in \(ms(t1)) ms, with no window")
        return .on(app)
    }

    // Its window: the browser on, a window asked of its copy (linked by the session before) and found. Given up for another
    // pick before it's asked for, never after: it's kept for the next pick of it.
    func openBrowser(_ target: HostTarget, rect: CGRect?, for o: Opening) async -> Outcome {
        guard let its = target.chromium, let profile = target.copyWindow?.profile else { return .failed(.window, "not a browser's page") }
        let id = target.id, t0 = sys.now(), name = Self.browserName(its.browser)
        func givenUp() -> Bool { quitting || !o.ahead && (o.picks == 0 || o.wanted?() == false) }
        let app: HostApp
        switch await browserOn(its.bundle) {
        case .failed(let step, let why): return .failed(step, why)
        case .on(let on): app = on
        }
        let pid = app.pid, asks = browserAsks[pid] ?? Turns(), onIn = ms(t0)
        browserAsks[pid] = asks
        return await asks.take {
            await untilShown { !givenUp() && sys.processRuns(pid: pid) } // (Margin hidden, the browser with it)
            guard !givenUp() else { return .failed(given.step, given.why) }
            let first = !hosts.values.contains { $0.pid == pid }, ax = hosts.values.first { $0.pid == pid }?.ax ?? sys.accessibility()
            starting[pid] = id
            defer { if starting[pid] == id { starting[pid] = nil } }
            if first { onEveryStage(pid) }
            // (A hidden app's new window is never drawn.)
            asleep.remove(pid)
            if sys.isHidden(pid: pid) == true {
                _ = sys.unhide(pid: pid)
                let t = sys.now()
                while sys.isHidden(pid: pid) == true, sys.now() - t < options.unhideWait { await sys.sleep(0.01) }
            }
            let there = Set((sys.serverWindows(pid: pid) ?? []).map(\.number))
            let t1 = sys.now()
            guard let made = await requestBrowserWindow?(profile, its.item) else {
                return givenUp() ? .failed(given.step, given.why) : .failed(.window, "\(name)'s extension wasn't asked for a window (no link)")
            }
            var number: Int?
            let t2 = sys.now() // (the ask can wait for a link that went down)
            while number == nil, sys.now() - t2 < options.windowWait, sys.processRuns(pid: pid), !quitting {
                number = newWindow(pid, besides: there, near: made.bounds)
                if number == nil { await sys.sleep(options.every) }
            }
            guard let number else {
                emit(.releasedSafariWindow(profile, .main, made.id))
                leaving.append(Leaving(profile: profile, copy: made.id, pid: pid, window: nil))
                closeLeaving()
                return quitting ? .failed(given.step, given.why) : .failed(.window, "no new \(name) window within \(Int(options.windowWait)) s")
            }
            let foundIn = ms(t1)
            let window = await ax.window(pid: pid, number: number) ?? HostWindow(number: number, fullScreen: false)
            let h = Host(id: id, target: target, app: app, byMargin: true, ax: ax, window: window, at: sys.now())
            (h.copy, h.top, h.rect) = (made.id, await titleBar(ax, pid, number), rect)
            hosts[id] = h
            if first {
                hasWindow?(pid)
                watch(pid)
            }
            stays?()
            // (Made in front by the browser itself: under Margin's base again, and under what's shown.)
            restack?()
            if !visible.isEmpty { raiseShown(anyway: true) }
            let placed = await place(h)
            await offStages(pid)
            count("opened")
            emit(.opened(id, ms: ms(t0)))
            note("\(id): open: \(name) \(onIn) ms, its window \(number) \(foundIn) ms after the ask, in place \(ms(t0)) ms (\(r(sys.bounds(window: number)))\(placed ? "" : ", its own size"))")
            return .ready(h)
        }
    }

    // Margin quits: their pages' windows closed by their copies, before their browsers quit.
    func closePages(keeping: Set<pid_t>) async {
        let its = hosts.values.filter { $0.isPage && !$0.isSafari && !keeping.contains($0.pid) }
        guard !its.isEmpty else { return }
        for h in its { h.looking?.cancel(); hosts[h.id] = nil; unwatch(h.pid) }
        var closes: [Task<Bool, Never>] = []
        for h in its {
            guard let copy = h.copy else { continue }
            let profile = h.target.copyWindow?.profile
            closes.append(Task { await closeSafariWindow?(profile, copy) == true })
        }
        var closed = 0
        for c in closes where await c.value { closed += 1 }
        note("quit: \(closed) of \(its.count) of the other browsers' pages closed")
    }
}
