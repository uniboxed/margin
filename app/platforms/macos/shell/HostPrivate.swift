// A browser's private window in Margin's page area (⇧⌘N, margin-core session/private.rs): the browser's own window, whole,
// over the page area as an app's is. Margin knows its browser and its number, and nothing of what's in it.
//
// - It's asked for once its browser runs and the windows there are are noted: of the browser's copy of Margin where there
//   is one (the core asks it), else by the browser's own menu, found by its key, the same in every language.
// - The one that came is known by that and by where it was asked for, never by its title. None, or two that could be it:
//   nothing is shown, and the person is told. **Never a normal window in its place.**
// - Closing it presses its own close button: a page in it can ask first, and its row stays until it's gone.
// - A window of a browser Margin runs that nobody asked for, that stands for half a second and that none of its copies
//   lists (`takesIn`): a row of its own too, or it would lie under Margin's page where nobody finds it.
// - Where Margin's extension may be in private windows, its copy makes one for each page, with a title bar and nothing else
//   (`PrivateAsk.bare`): that's a page of a private window of Margin's own (⇧⌘N), its title bar under Margin's toolbar and
//   Margin's keys over it, as a web page's (`Host.paged`). Known by the place it was made at. One that's left with nobody to
//   show it (Margin ended without its quit, an answer that came late) is closed: only one its copy names as made by it, or one
//   at the place Margin itself asked for. Any other private window is the person's own, and left alone.
// - Nothing of it is written down. The log says its browser, its number and how long it took.
//
// What only a real screen can say (each browser's menu, its address field, a second start of Firefox) is behind one
// function each, in `PrivateDoor`.

import AppKit
import ApplicationServices

/// What a browser's menu says of its own New Private Window.
nonisolated enum PrivateMenu: Equatable, Sendable {
    case ready // there, and it can be picked (or was)
    case off // greyed, or gone: private windows are turned off
    case unread // its menu bar didn't answer
}

/// What Margin asks of a browser for a private window.
nonisolated protocol PrivateDoor: Sendable {
    /// Its menu's New Private Window, by its key with ⇧⌘; `press`: picked, else only read.
    func menu(_ pid: pid_t, key: String, press: Bool) async -> PrivateMenu
    /// An address put into that window's own address field and entered. False: not taken (that window isn't its main one).
    func enters(_ address: String, _ pid: pid_t, window: Int) async -> Bool
    /// The same browser started once more, only to open a private window at that address in the one that runs.
    func startsAgain(_ pid: pid_t, at address: String) async -> Bool
    /// Whether a window is one the browser browses in, with a toolbar and an address field (not its settings, its bookmarks
    /// or a page's popup). Nil: not known.
    func browses(_ pid: pid_t, window: Int) async -> Bool?
}

nonisolated final class PrivateDoorAX: BrowserToolbarAX, PrivateDoor, @unchecked Sendable {
    func menu(_ pid: pid_t, key: String, press pick: Bool) async -> PrivateMenu {
        await act { [self] in
            let app = app(pid)
            guard element(app, kAXMenuBarAttribute) != nil else { return .unread }
            // (A menu can still be on its way just after its browser's start.)
            let t0 = Date()
            var item = menuItem(app, key: key, .shift)
            while item == nil, Date().timeIntervalSince(t0) < 1 { usleep(100_000); item = menuItem(app, key: key, .shift) }
            guard let item, (attr(item, kAXEnabledAttribute) as? Bool) != false else { return .off }
            return !pick || press(item) ? .ready : .unread
        } ?? .unread
    }
    func enters(_ address: String, _ pid: pid_t, window: Int) async -> Bool {
        await act { [self] in
            let app = app(pid)
            ahead(app, window)
            // (Never into another window: that one's address would be this one's.)
            guard let its = element(app, kAXMainWindowAttribute), number(its) == window, let field = field(its) else { return false }
            AXUIElementSetAttributeValue(field, kAXFocusedAttribute as CFString, kCFBooleanTrue)
            guard AXUIElementSetAttributeValue(field, kAXValueAttribute as CFString, address as CFString) == .success, str(field, kAXValueAttribute) == address else { return false }
            return AXUIElementPerformAction(field, kAXConfirmAction as CFString) == .success
        } ?? false
    }
    func startsAgain(_ pid: pid_t, at address: String) async -> Bool {
        guard !PrivateCalls.inTests, let program = NSRunningApplication(processIdentifier: pid)?.executableURL else { return false }
        let start = Process()
        (start.executableURL, start.arguments) = (program, GeckoSetup.privately(address) + GeckoSetup.profileArguments())
        (start.standardOutput, start.standardError) = (FileHandle.nullDevice, FileHandle.nullDevice)
        return (try? start.run()) != nil
    }
    func browses(_ pid: pid_t, window: Int) async -> Bool? {
        await act { [self] in windows(app(pid)).first { number($0) == window }.map { field($0) != nil } }
    }
    // Its address field: the widest one in its toolbar.
    private func field(_ window: AXUIElement) -> AXUIElement? {
        let bars = find(under: window, deep: 6) { _, role in role == kAXToolbarRole }
        let fields = bars.flatMap { find(under: $0, deep: 6) { _, role in role == kAXTextFieldRole || role == kAXComboBoxRole } }
        return fields.map { ($0, wide($0)) }.filter { $0.1 >= 100 }.max { $0.1 < $1.1 }?.0
    }
    private func wide(_ e: AXUIElement) -> CGFloat {
        var size = CGSize.zero
        guard let v = attr(e, kAXSizeAttribute), CFGetTypeID(v) == AXValueGetTypeID(), AXValueGetValue(v as! AXValue, .cgSize, &size) else { return 0 }
        return size.width
    }
}

/// What the core says of a private window it's asked for (margin-core session/private.rs `private_window`).
nonisolated enum PrivateAsk: Equatable, Sendable {
    case made // its copy says it made it
    case bare(CGRect?, unknown: Bool) // its copy made a page's, there. `unknown`: perhaps, too late to be used: found and closed
    case menu(String?) // by its browser's own menu, at that address
    case not(HostStep)
}

/// What a browser's copies of Margin say of a window with no address field that no row shows (HostedSession `leftPrivate`).
nonisolated enum LeftPrivate: Equatable, Sendable {
    case own // one made it, for a private page of Margin's
    case more // none lists it, and they have more private windows than Margin shows: it may be one, whoever's
    case no // one lists it, or they have no more than those, or they didn't say
}

extension HostEngine {
    enum PrivateFound: Equatable { case one(Int), none, several }
    // Which of the windows that weren't there before is the one asked for: where it was asked for, else the only one its
    // browser browses in. (`browses` nil: not known, so it counts.)
    nonisolated static func found(_ new: [(number: Int, bounds: CGRect, browses: Bool?)], near at: CGRect?) -> PrivateFound {
        let its = new.filter { $0.browses != false }
        let there = its.filter { w in at.map { stands(w.bounds, $0) } ?? false }
        if there.count == 1 { return .one(there[0].number) }
        return its.isEmpty ? .none : its.count == 1 ? .one(its[0].number) : .several
    }

    // The one its copy made for a page: where that says it is, and nowhere else. (Whether it has an address field tells two there apart.)
    nonisolated static func foundBare(_ new: [(number: Int, bounds: CGRect, browses: Bool?)], at: CGRect?) -> PrivateFound {
        let there = new.filter { w in at.map { stands(w.bounds, $0) } ?? false }
        let its = there.count > 1 ? there.filter { $0.browses == false } : there
        return there.isEmpty ? .none : its.count == 1 ? .one(its[0].number) : .several
    }
    nonisolated static func stands(_ a: CGRect, _ at: CGRect) -> Bool {
        abs(a.minX - at.minX) <= 4 && abs(a.minY - at.minY) <= 4 && abs(a.width - at.width) <= 4 && abs(a.height - at.height) <= 4
    }

    // Why its browser's menu has no private window to give. (Safari's is greyed by Screen Time, another's by who manages the Mac.)
    private func whyOff(_ b: Browser) -> HostStep { b.tabbed ? .privateLimited : .privateOff }

    func openPrivate(_ target: HostTarget, rect: CGRect?, for o: Opening) async -> Outcome {
        guard let name = target.privateBrowser, let b = Browsers.named(name) else { return .failed(.window, "not a browser") }
        let id = target.id, t0 = sys.now(), own = HostTarget.itemBrowser(name)
        func givenUp() -> Bool { quitting || o.picks == 0 || o.wanted?() == false }
        let app: HostApp, asks: Turns, ax: HostAX
        if b.tabbed {
            switch await safariOn(for: id) {
            case .on(let run): (app, asks, ax) = (run.app, run.asks, run.ax)
            case .failed(let step, let why): return .failed(step, why)
            }
        } else {
            guard let own else { return .failed(.launch, "not a browser Margin hosts") }
            switch await browserOn(own.bundle, keepFor: id) {
            case .failed(let step, let why): return .failed(step, why)
            case .on(let on): app = on
            }
            asks = browserAsks[app.pid] ?? Turns()
            browserAsks[app.pid] = asks
            ax = hosts.values.first { $0.pid == app.pid }?.ax ?? sys.accessibility()
        }
        let pid = app.pid, onIn = ms(t0)
        var stagedHere = false
        let result: Outcome = await asks.take {
            await untilShown { !givenUp() && sys.processRuns(pid: pid) } // (Margin hidden, the browser with it)
            while b.tabbed, roams, desktopAway, !givenUp(), sys.processRuns(pid: pid) { await sys.sleep(0.05) } // (it would come up where the person is)
            let kept = keepsStart[pid] == id
            defer { if kept { keepsStart[pid] = nil; keptStart[pid] = nil } }
            guard !givenUp() || kept else { return .failed(given.step, given.why) }
            let first = !b.tabbed && !hosts.values.contains { $0.pid == pid }, stages = b.tabbed ? hides && staged(pid) && sys.marksStages : first
            starting[pid] = id
            defer { if starting[pid] == id { starting[pid] = nil } }
            if stages { onEveryStage(pid); stagedHere = true }
            // (A hidden app's new window is never drawn.)
            asleep.remove(pid)
            if startWindows[pid] == nil, sys.isHidden(pid: pid) == true {
                _ = sys.unhide(pid: pid)
                let t = sys.now()
                while sys.isHidden(pid: pid) == true, sys.now() - t < options.unhideWait { await sys.sleep(0.01) }
            }
            let t1 = sys.now()
            var number: Int?, address: String?, bare = false
            // The one it was asked for, told from the windows there were. One that came somewhere else: maybe a normal one (another
            // app's link), and what's private would be typed into it. A copy lists that one, and never a private one; none to
            // say so: a moment for another to come.
            @MainActor func comes(besides there: Set<Int>, near: CGRect?) async -> Int? {
                let t2 = sys.now()
                var last = PrivateFound.none, normal: Set<Int> = [], alone = (number: 0, since: t2), says = true
                while sys.now() - t2 < options.windowWait, sys.processRuns(pid: pid), !quitting {
                    let its = await new(pid, besides: there.union(normal)), known = normal.count
                    last = bare ? Self.foundBare(its, at: near) : Self.found(its, near: near)
                    var sure = says
                    if case .one(let n) = last, bare || its.contains(where: { w in w.number == n && near.map { Self.stands(w.bounds, $0) } == true }) { return n }
                    for w in its where !bare && says && w.browses != false {
                        let t3 = sys.now()
                        switch await listsWindow?(name, w.bounds) ?? nil {
                        case true?:
                            note("\(id): window \(w.number) came too, one of its browser's normal ones: left")
                            normal.insert(w.number)
                        case false?: break
                        case nil: (sure, says) = (false, sys.now() - t3 < 1) // (an answer lost: not asked for again)
                        }
                    }
                    if normal.count > known { continue }
                    if case .one(let n) = last {
                        if alone.number != n { alone = (n, sys.now()) }
                        // (Still the only one, and where they looked for it.)
                        if sure || sys.now() - alone.since >= options.privateSettle, sys.bounds(window: n) == its.first(where: { $0.number == n })?.bounds,
                           Self.found(await new(pid, besides: there.union(normal)), near: near) == last { return n }
                    }
                    await sys.sleep(options.every)
                    // (Two that could be it, and nothing that tells them apart any more.)
                    if last == .several, sys.now() - t2 > options.privateSettle { break }
                }
                if last == .several { count("two private windows at once") }
                // (It may still come, with nobody to show it: `leftAlone`.)
                if bare, let near { lateAt[pid] = near }
                return nil
            }
            await comesUpHere(app) { !givenUp() || kept }
            let page = rect ?? placement.page, at = page.width > 0 ? page.integral : nil // where it's to be
            func tooLate() -> Outcome { noWindow(pid, .window, "\(b.name)'s copy didn't say in time that its page has a window") }
            if kept {
                // Policy can turn even a private start into a normal window. Start empty and check before handing it an address.
                while number == nil, sys.now() - t1 < options.windowWait, sys.processRuns(pid: pid), !quitting {
                    number = keptStart.removeValue(forKey: pid)
                    if number == nil { await sys.sleep(options.every) }
                }
                if let n = number {
                    let there = Set((sys.serverWindows(pid: pid) ?? []).map(\.number)).union([n])
                    switch b.privateKey == nil ? nil : await requestPrivate?(id, at) {
                    case .menu(let to):
                        let menu = await privateDoor.menu(pid, key: b.privateKey ?? "", press: false)
                        guard menu == .ready else {
                            _ = await ax.close(pid: pid, window: n)
                            return .failed(menu == .off ? whyOff(b) : .window, "private browsing unavailable at startup")
                        }
                        address = to
                    case .bare(let near, let unknown):
                        // (Its copy linked meanwhile, and made the page a window of its own: the empty one goes.)
                        bare = true
                        if unknown { await closesLate(pid, near, besides: there, ax) }
                        number = unknown ? nil : await comes(besides: there, near: near)
                        Task { await goes(n, pid, ax) }
                        if unknown { return tooLate() }
                    case nil, .made, .not:
                        _ = await ax.close(pid: pid, window: n)
                        return .failed(given.step, given.why)
                    }
                }
            } else {
                while startWindows[pid]?.isEmpty == true, sys.now() - t1 < options.windowWait { await sys.sleep(options.every) }
                @MainActor func now() async -> Set<Int>? {
                    guard let list = sys.serverWindows(pid: pid) else { return nil }
                    return Set(list.map(\.number)).union((await ax.windows(pid: pid) ?? []).map(\.number))
                }
                guard var there = await now() else { return noWindow(pid, .window, "couldn't read the browser's windows") }
                var near: CGRect?
                switch await requestPrivate?(id, at) {
                case nil: return .failed(given.step, given.why)
                case .not(let step): return .failed(step, "\(b.name) opens no private window")
                case .made: near = at
                case .bare(let its, let unknown):
                    (near, bare) = (its ?? at, true)
                    if unknown {
                        await closesLate(pid, near, besides: there, ax)
                        return tooLate()
                    }
                case .menu(let to):
                    guard let key = b.privateKey else { return .failed(.window, "\(b.name) has no private windows") }
                    let again = b.privateStarts && to != nil // (its address given as it's started once more: `startsAgain`)
                    // (Safari opens one as it starts, whatever it's told: there before the private one, or it's taken for that.)
                    while b.tabbed, let run = safari, sys.now() < run.firstBy, await now()?.isEmpty != false, sys.processRuns(pid: pid), !quitting { await sys.sleep(options.every) }
                    if let more = await now() { there.formUnion(more) } // (its copy may have been waited for: what came meanwhile is none of it)
                    switch await privateDoor.menu(pid, key: key, press: !again) {
                    case .off: return .failed(whyOff(b), "\(b.name)'s menu has no private window to open")
                    case .unread: return noWindow(pid, .window, "\(b.name)'s menu wasn't read")
                    case .ready: break
                    }
                    if again, let to { if await !privateDoor.startsAgain(pid, at: to) { return noWindow(pid, .window, "\(b.name) wasn't asked") } } else { address = to }
                }
                number = await comes(besides: there, near: near)
            }
            guard let number else { return quitting ? .failed(given.step, given.why) : noWindow(pid, .window, "no new private window of \(b.name)'s was known") }
            guard cameUpHere(number) else {
                _ = await ax.close(pid: pid, window: number)
                return .failed(given.step, given.why)
            }
            if let address, await !privateDoor.enters(address, pid, window: number) {
                _ = await ax.close(pid: pid, window: number)
                return .failed(.privateAddress, "the private window didn't accept an address")
            }
            let foundIn = ms(t1), h = await holds(number, of: app, as: target, ax, rect: rect)
            if bare { (h.paged, h.top) = (true, await pageTop(ax, pid, number, safaris: b.tabbed)) }
            if first { hasWindow?(pid); watch(pid) }
            stays?()
            // (Ordered in by the browser itself: under Margin's base again, and under what's shown.)
            restack?()
            if !visible.isEmpty { raiseShown(anyway: true) }
            let placed = await place(h)
            if stages || !b.tabbed { await offStages(pid) }
            if bare { readsTop(h) }
            count("opened")
            emit(.opened(id, ms: ms(t0)))
            note("\(id): open: \(b.name) \(onIn) ms, its window \(number)\(bare ? ", its page's alone," : "") \(foundIn) ms after the ask, in place \(ms(t0)) ms\(placed ? "" : ", its own size")")
            return .ready(h)
        }
        if stagedHere, case .failed = result { await offStages(pid) }
        return result
    }
    // What's above the page in one made for a page: its title bar. (In Safari by where its page is, once that's there.)
    private func pageTop(_ ax: HostAX, _ pid: pid_t, _ window: Int, safaris: Bool) async -> CGFloat {
        if safaris, let top = await ax.safariHead(pid: pid, window: window)?.page, (10...80).contains(top) { return top }
        return await titleBar(ax, pid, window)
    }
    // (Read as the window came, its page wasn't in it yet: again a little later.)
    private func readsTop(_ h: Host) {
        guard h.ofSafari else { return }
        Task {
            for wait in [0.3, 1.2] {
                await sys.sleep(wait)
                guard hosts[h.id] === h, !quitting, !following else { return }
                let top = await pageTop(h.ax, h.pid, h.window, safaris: true)
                guard hosts[h.id] === h, abs(top - h.top) > 0.5 else { continue }
                h.top = top
                _ = await serial { await place(h) }
                boundsChanged?(h.window)
            }
        }
    }
    // One its copy perhaps made, too late to be used: closed as it comes, seen by nobody.
    private func closesLate(_ pid: pid_t, _ at: CGRect?, besides there: Set<Int>, _ ax: HostAX) async {
        let t0 = sys.now()
        while sys.now() - t0 < min(options.windowWait, 3), sys.processRuns(pid: pid), !quitting {
            if case .one(let n) = Self.foundBare(await new(pid, besides: there), at: at) {
                count("a private page's window come too late")
                note("window \(n) of pid \(pid): a private page's, come too late: closed")
                if await ax.close(pid: pid, window: n) == .success { return }
                break
            }
            await sys.sleep(options.every)
        }
        if let at { lateAt[pid] = at } // (`leftAlone`)
    }
    // The empty window its browser started with, no more use for it: closed, asked again while it isn't (as `dropsStart`).
    private func goes(_ window: Int, _ pid: pid_t, _ ax: HostAX) async {
        let t0 = sys.now()
        while sys.processRuns(pid: pid), !quitting, sys.bounds(window: window) != nil, sys.now() - t0 < 3 {
            _ = await ax.close(pid: pid, window: window)
            await sys.sleep(0.3)
        }
    }
    private func new(_ pid: pid_t, besides there: Set<Int>) async -> [(number: Int, bounds: CGRect, browses: Bool?)] {
        let its = (sys.serverWindows(pid: pid) ?? []).filter { w in
            w.layer == 0 && !there.contains(w.number) && !quickWindows.contains(w.number) && !hosts.values.contains { $0.window == w.number }
        }.map { (number: $0.number, bounds: sys.bounds(window: $0.number) ?? $0.bounds) }.filter { $0.bounds.width >= 200 && $0.bounds.height >= 200 }
        var out: [(number: Int, bounds: CGRect, browses: Bool?)] = []
        for w in its { out.append((w.number, w.bounds, await privateDoor.browses(pid, window: w.number))) }
        return out
    }
    private func holds(_ number: Int, of app: HostApp, as target: HostTarget, _ ax: HostAX, rect: CGRect?) async -> Host {
        let window = await ax.window(pid: app.pid, number: number) ?? HostWindow(number: number, fullScreen: false)
        let h = Host(id: target.id, target: target, app: app, byMargin: true, ax: ax, window: window, at: sys.now())
        h.rect = rect
        hosts[target.id] = h
        return h
    }

    // One is open, in view or not.
    var privateOpen: Bool { hosts.values.contains(where: \.isPrivate) || opening.contains { $0.key.raw.hasPrefix("private:") } }
    // ...or was a moment ago: what it left is heard of a little later (Downloads.swift).
    var privateLately: Bool { privateOpen || sys.now() - privateAt < 3 }

    // ---- closing ----

    // Its own close button; heard as any window's end (`pageGone`), and its row goes with that. One that's still there
    // asks something: shown, so that the person can answer.
    func closePrivate(_ h: Host) async {
        let answer = await h.ax.close(pid: h.pid, window: h.window), t0 = sys.now()
        while hosts[h.id] === h, !privateGone(h), sys.now() - t0 < 1 { await sys.sleep(0.05) }
        guard hosts[h.id] === h else { return }
        if privateGone(h) { return await pageGone(h) }
        note("\(h.id): still there after its close button\(answer == .success ? "" : " wasn't taken")")
        if visible[h.id] == nil { emit(.broughtForward(h.id)) }
    }
    // (Safari lists a window a while after it's closed: drawn nowhere, its browser not hidden.)
    func privateGone(_ h: Host) -> Bool {
        sys.bounds(window: h.window) == nil || sys.isHidden(pid: h.pid) == false && sys.orderedIn(window: h.window) == false && !hidden
    }
    // Margin quits: these first, so that none is left to a browser that keeps its windows for its next start.
    func closePrivates() async {
        let its = hosts.values.filter { $0.isPrivate }
        guard !its.isEmpty else { return }
        for h in its { h.looking?.cancel(); hosts[h.id] = nil }
        let asked = its.map { h in Task { _ = await h.ax.close(pid: h.pid, window: h.window) } }, t0 = sys.now()
        for a in asked { await a.value }
        while sys.now() - t0 < 1, its.contains(where: { !privateGone($0) }) { await sys.sleep(0.02) }
        note("quit: \(its.filter(privateGone).count) of \(its.count) private windows closed in \(ms(t0)) ms")
    }

    // ---- one nobody asked Margin for ----

    // A browser's own window among Margin's (its File menu's, one its Dock icon opened), half a second there: whether it's a
    // page's is its copies' to say (the core's `strayWindow`), and one that's none's gets a row. The ones a page of Safari's
    // opened stay over that page as ever.
    func looksForUnasked(_ list: [ServerWindow]) {
        guard strayWindow != nil, !quitting, !hidden, !desktopAway, let base = list.first(where: { $0.number == marginWindow })?.bounds else { return }
        let mine = Set(hosts.values.map(\.window))
        var there: Set<Int> = []
        for w in list where w.isWindow && w.bounds.width >= 400 && w.bounds.height >= 300 && w.bounds.intersects(base) && !mine.contains(w.number) {
            guard let browser = unaskedBrowser(w) else { continue }
            there.insert(w.number)
            // One wake per try. A look can come on every frame while moving a window.
            guard let seen = unasked[w.number] else {
                unasked[w.number] = (sys.now(), 0, sys.now() + options.unaskedAfter)
                Task { await sys.sleep(options.unaskedAfter); look() }
                continue
            }
            guard seen.tries < 3, sys.now() >= seen.next else { continue }
            // (Its browser starts still, no copy of it there to ask: this is the window it started with, as a rule. On a slow Mac
            // Safari's was taken for the person's own, and shown for a second until it was closed, 2026-12-31.)
            if browserLinked?(browser.id) == false, sys.now() - seen.since < options.unlinkedAfter {
                unasked[w.number]?.next = sys.now() + 1
                Task { await sys.sleep(1); look() }
                continue
            }
            unasked[w.number] = (seen.since, seen.tries + 1, .infinity)
            Task {
                await takesIn(w, browser, since: seen.since)
                guard let current = unasked[w.number], current.since == seen.since, current.tries < 3,
                      !hosts.values.contains(where: { $0.window == w.number }) else { return }
                unasked[w.number]?.next = sys.now() + 3
                await sys.sleep(3)
                look()
            }
        }
        unasked = unasked.filter { there.contains($0.key) }
    }
    private func unaskedBrowser(_ w: ServerWindow) -> Browser? {
        guard let app = launched[w.pid], starting[w.pid] == nil, !quickComes, !quickWindows.contains(w.number), !passing(w), lent == nil, forPerson[w.pid] == nil,
              let b = Browsers.all.first(where: { $0.bundles.contains(app.bundleId) }), b.tabbed || HostTarget.itemBrowser(b.id)?.bundle == app.bundleId else { return nil }
        // sortWindows may have put a new Safari window over the page it came from. Its own address field and
        // the copies' lists below tell it apart from a sign-in popup.
        if b.tabbed { guard let run = safari, run.app.pid == w.pid, !run.lends, !run.asksNow else { return nil } }
        let its = Set(hosts.values.filter { $0.pid == w.pid }.map(\.window))
        return sys.associatedWindows(w.number).map { its.isDisjoint(with: $0) } ?? true ? b : nil
    }
    private func takesIn(_ w: ServerWindow, _ b: Browser, since: Double) async {
        switch await privateDoor.browses(w.pid, window: w.number) {
        case true: await rowFor(w, b)
        case false: await leftAlone(w, b, since: since)
        default: return
        }
    }
    // One with no address field that a copy made for a private page of Margin's, and that no row shows. Its page was asked for by
    // a Margin that ended without its quit, or it came after its pick was given up: closed by its own button. Else its row is on
    // its way, and has the time for it; what's still there then has one of its own, with its title bar, and so has one that asks
    // something before it closes: none lies where nobody sees it.
    // (Its copy may not know it by now, its answer lost: at the very place it was asked for, it's that one. Every other private
    // window, a sign-in one of the person's own or its browser's settings, is no business of Margin's.)
    private func leftAlone(_ w: ServerWindow, _ b: Browser, since: Double) async {
        let shown = hosts.values.filter { $0.pid == w.pid && $0.isPrivate }.count
        guard let leftPrivate, let at = sys.bounds(window: w.number) else { return }
        let its = await leftPrivate(b.id, at, shown), late = lateAt[w.pid].map { Self.stands(at, $0) } == true
        guard its == .own || late && its == .more, !quitting, unaskedBrowser(w) != nil,
              !hosts.values.contains(where: { $0.window == w.number }) else { return }
        if late || leftWindows.contains(w.number) {
            if late { lateAt[w.pid] = nil }
            count("a private page's window left over")
            note("window \(w.number) of pid \(w.pid): a private page's, nobody's now: closed")
            _ = await axOf(w.pid).close(pid: w.pid, window: w.number)
            let t0 = sys.now()
            while sys.bounds(window: w.number) != nil, sys.orderedIn(window: w.number) != false {
                guard sys.now() - t0 < 1 else { return await rowFor(w, b) }
                await sys.sleep(0.05)
            }
        } else if sys.now() - since >= options.leftAfter { await rowFor(w, b) }
    }
    private func axOf(_ pid: pid_t) -> HostAX {
        safari.flatMap { $0.app.pid == pid ? $0.ax : nil } ?? hosts.values.first { $0.pid == pid }?.ax ?? sys.accessibility()
    }
    private func rowFor(_ w: ServerWindow, _ b: Browser) async {
        guard let at = sys.bounds(window: w.number), let app = launched[w.pid], unaskedBrowser(w) != nil,
              let target = await strayWindow?(b.id, at), !quitting, hosts[target.id] == nil, sys.bounds(window: w.number) != nil,
              !hosts.values.contains(where: { $0.window == w.number }) else { return }
        let first = !b.tabbed && !hosts.values.contains { $0.pid == w.pid }
        await holds(w.number, of: app, as: target, axOf(w.pid), rect: nil).unasked = true
        if first { hasWindow?(w.pid); watch(w.pid) }
        safari?.others.remove(w.number)
        safari?.popups[w.number] = nil
        stays?()
        count("a window nobody asked for taken in")
        note("\(target.id): window \(w.number), that nobody asked Margin for: in its place")
    }
}
