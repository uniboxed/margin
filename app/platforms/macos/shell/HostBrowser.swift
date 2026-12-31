// A page of Chrome's, Edge's or Firefox's: each web item's is a window of its own, a popup its browser's copy makes round
// the item's tab (margin-core `item_popups`, as on Windows): a title bar, no tabs and no address field (read on macOS 27.3,
// 2026-12-23), so it lies over the page area as a page of Safari's does, its title bar under Margin's toolbar.
//
// - The browser is a run of Margin's own, started with no window and no Dock icon (Firefox: with an empty
//   one, closed again, and its icon). The person's own, open already, is left alone. It runs on when its last page closes,
//   and quits with Margin.
// - A window is asked of its copy, one at a time: it's the one that wasn't there before.

import AppKit

extension HostEngine {
    enum BrowserStart { case on(HostApp), failed(HostStep, String) }
    // What's above the page in such a popup: its title bar alone, its buttons in the middle of it (else as high as
    // macOS makes one for Margin).
    func titleBar(_ ax: HostAX, _ pid: pid_t, _ window: Int) async -> CGFloat {
        let button = await ax.titleButtons(pid: pid, window: window)?.first
        if let button, case let high = 2 * button.midY, (20...40).contains(high) { return high.rounded() }
        return NSWindow.frameRect(forContentRect: .zero, styleMask: .titled).height
    }

    private func runs(_ bundle: String) -> HostApp? { sys.running(bundleId: bundle).first { sys.processRuns(pid: $0.pid) } }

    // The browser, started if it isn't running. One start, however many wait for it.
    func browserOn(_ bundle: String, keepFor: HostID? = nil) async -> BrowserStart {
        if let under = browserStarts[bundle] { return await under.value }
        let start = Task { let end = await startBrowser(bundle, keepFor: keepFor); browserStarts[bundle] = nil; return end }
        browserStarts[bundle] = start
        return await start.value
    }
    private func startBrowser(_ bundle: String, keepFor: HostID?) async -> BrowserStart {
        let t0 = sys.now()
        if let step = lacksAccess { return .failed(step, "Accessibility is off for Margin.") }
        await recovered()
        await closing[bundle]?.value
        // (One that ended is still listed for a moment.)
        while !sys.running(bundleId: bundle).isEmpty, runs(bundle) == nil, sys.now() - t0 < 3 { await sys.sleep(options.every) }
        if let app = runs(bundle) {
            return launched[app.pid]?.identifies(app) == true ? .on(app) : .failed(.outside, "\(bundle) is already open outside Margin. Its windows were left in place.")
        }
        guard !quitting else { return .failed(given.step, given.why) }
        let t1 = sys.now()
        guard let its = HostTarget.itemBrowser(bundle: bundle) else { return .failed(.launch, "not a browser Margin hosts") }
        // (Those with no word an address is read from take an app's too: its windows in place at once, not grown and faded in.)
        let arguments = its.arguments + options.browserArguments(its.id) + (its.readsWords ? [] : options.appArguments) + options.squareArguments
        // (One that starts with a window starts hidden. Firefox: with a Dock icon always, as it takes one with the first window
        // it shows, its nsCocoaWindow::Show, and started without it came to the front by that, over Margin, 2026-12-26.)
        let hidden = its.startsWithWindow
        let asked = hidesFromDock() && !hidden ? sys.launchDockless(bundleId: bundle, arguments: arguments, hidden: hidden) : sys.launchDocked(bundleId: bundle, arguments: arguments, hidden: hidden)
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
        note("\(bundle) started in \(ms(t1)) ms\(its.startsWithWindow ? "" : ", with no window")")
        if its.startsWithWindow {
            keepsStart[app.pid] = keepFor
            startWindows[app.pid] = []
            Task { await dropsStart(app, its) }
        }
        return .on(app)
    }
    // The empty window it started with, hidden with its browser: unhidden once it's there (the browser's extensions don't
    // run before; an unhidden app's windows come in under the front one's) and put under Margin, closed once its copy has
    // linked (or none has in all that time). A private open can take this empty window once it has checked the menu.
    private func dropsStart(_ app: HostApp, _ its: HostTarget.ItemBrowser) async {
        let pid = app.pid, t0 = sys.now()
        defer { startWindows[pid] = nil }
        func lives() -> Bool { sys.processRuns(pid: pid) && !quitting }
        var linked = false
        while lives(), !linked, sys.now() - t0 < options.startWindowWait {
            if startWindows[pid]?.isEmpty == true {
                let there = (sys.serverWindows(pid: pid) ?? []).filter { $0.layer == 0 && $0.bounds.width >= 200 && $0.bounds.height >= 100 }.map(\.number)
                if !there.isEmpty {
                    await untilShown(lives) // (Margin hidden, the browser with it)
                    guard lives() else { return }
                    _ = sys.unhide(pid: pid)
                    startWindows[pid] = Set(there)
                    restack?()
                    if !visible.isEmpty { raiseShown(anyway: true) }
                    if keepsStart[pid] != nil, there.count == 1 { keptStart[pid] = there.first; return }
                }
            }
            linked = startWindows[pid]?.isEmpty == false && browserLinked?(its.id) == true
            if !linked { await sys.sleep(options.every) }
        }
        let ax = sys.accessibility()
        for n in startWindows[pid] ?? [] where lives() {
            let t = sys.now()
            while lives(), sys.bounds(window: n) != nil, sys.now() - t < 3 {
                _ = await ax.close(pid: pid, window: n)
                let asked = sys.now()
                while sys.bounds(window: n) != nil, sys.now() - asked < 0.5 { await sys.sleep(options.every) }
            }
            note("\(its.name): the window it started with \(sys.bounds(window: n) == nil ? "closed" : "still open") \(ms(t0)) ms after its start\(linked ? "" : ", no copy linked")")
        }
    }

    // Its window: the browser on, a window asked of its copy (linked by the session before) and found. Given up for another
    // pick before it's asked for, never after: it's kept for the next pick of it.
    func openBrowser(_ target: HostTarget, rect: CGRect?, for o: Opening) async -> Outcome {
        guard let its = target.itemPage, case (let profile?, let role)? = target.copyWindow else { return .failed(.window, "not a browser's page") }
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
            let t1 = sys.now()
            while startWindows[pid]?.isEmpty == true, sys.now() - t1 < options.windowWait { await sys.sleep(options.every) }
            // (A hidden app's new window is never drawn.)
            asleep.remove(pid)
            if sys.isHidden(pid: pid) == true {
                _ = sys.unhide(pid: pid)
                let t = sys.now()
                while sys.isHidden(pid: pid) == true, sys.now() - t < options.unhideWait { await sys.sleep(0.01) }
            }
            await comesUpHere(app) { !givenUp() }
            let there = Set((sys.serverWindows(pid: pid) ?? []).map(\.number))
            guard let made = await requestBrowserWindow?(profile, its.item, role, o.ahead && o.picks == 0) else {
                return givenUp() ? .failed(given.step, given.why) : noWindow(pid, .link, "\(name)'s extension wasn't asked for a window (no link)")
            }
            var number: Int?
            let t2 = sys.now() // (the ask can wait for a link that went down)
            while number == nil, sys.now() - t2 < options.windowWait, sys.processRuns(pid: pid), !quitting {
                // (Made round a page's new tab already: the popup the page opened may still be there, going, alone in the list.)
                number = newWindow(pid, besides: made.there ? startWindows[pid] ?? [] : there, near: made.bounds, exactly: made.there && made.bounds != nil && sys.now() - t2 < 0.5)
                if number == nil { await sys.sleep(options.every) }
            }
            guard let number, cameUpHere(number) else {
                emit(.releasedSafariWindow(profile, .main, made.id))
                leaving.append(Leaving(profile: profile, copy: made.id, pid: pid, window: number))
                closeLeaving()
                return quitting ? .failed(given.step, given.why) : noWindow(pid, .window, "no new \(name) window within \(Int(options.windowWait)) s")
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
            // (Made in front by the browser itself: under Margin's base again, and under what's shown. Not one that comes over it.)
            if inPlace?.id != id {
                restack?()
                if !visible.isEmpty { raiseShown(anyway: true) }
            }
            let placed = await place(h)
            await offStages(pid)
            count("opened")
            emit(.opened(id, ms: ms(t0)))
            note("\(id): open: \(name) \(onIn) ms, its window \(number) \(foundIn) ms after the ask, in place \(ms(t0)) ms (\(r(sys.bounds(window: number)))\(placed ? "" : ", its own size"))")
            return .ready(h)
        }
    }

    // ---- its toolbar, for a moment ----

    // An extension opens from its browser's toolbar and nowhere else, and a page's window here has none. So its copy makes an
    // ordinary window round the page (its page goes on: nothing is loaded again), with the toolbar, for as long as what
    // `press` opened there is open, then a popup again. Margin draws over the toolbar as over the title bar, from before
    // it's there until after it's gone, and the page starts lower meanwhile, as Safari's does (`overToolbar`).
    struct Lent {
        let id: HostID
        var remaking: HostID? // one window going, the other coming
        // (From the press until what it opens is there: none of a split's windows raised, and no pane taken for the one in use by
        // its window's keys. Raised then, the other pane's page of the same browser had them, and the panel shut as it came.)
        var opens = false
        var pressed = false
        var shuts = false // a press in Margin beside what's open
        var hung: HostHung?
        // (What its browser has beside every page of an ordinary window: its tabs at the side, Brave's sidebar. No side panel:
        // taken for one, the toolbar stayed in the page's window, and the browser's settings opened in it, 2026-12-27.)
        var side: CGFloat = 0
    }
    // Its tabs' row and its toolbar (`top`), and what's round the page on its other sides, Edge's frame: read as soon as its page
    // is there, and known from then on. (Chrome 159's to begin with.)
    struct Bar: Equatable {
        var top: CGFloat = 87, frame: CGFloat = 0
    }

    // (`waits`: how long the panel may take to come. A page or script of the extension's comes first.) Nil: no toolbar came.
    // `press`: nil when it wasn't taken, else the window of the browser's menu it was made in, which goes as the panel comes
    // (0: none).
    func overBrowserToolbar(_ window: Int, waits: Double, _ press: @escaping (Int) async -> Int?) async -> Bool? {
        guard itemToolbar != nil, let h = hosts.values.first(where: { $0.window == window && $0.isCopys && !$0.isSafari && !$0.isPrivate }) else { return nil }
        // (There already, beside a side panel: pressed in it.)
        if let lent, lent.id == h.id, lent.remaking == nil, lent.pressed, !lent.shuts { return await press(h.window) != nil }
        let pid = h.pid, asks = browserAsks[pid] ?? Turns()
        browserAsks[pid] = asks
        return await withCheckedContinuation { c in
            Task {
                await asks.take {
                    guard lent == nil, hosts[h.id] === h, h.window == window, visible[h.id] != nil, !quitting, !hidden else { return c.resume(returning: false) }
                    let t0 = sys.now(), popup = h.popupTop ?? h.top
                    h.popupTop = popup
                    lent = Lent(id: h.id)
                    defer { lent = nil }
                    let bar = bars[pid] ?? Bar(), copy = h.copy
                    let room = await makesRoom(h, bar)
                    defer { if room { widens?([:]) } }
                    tops(h, bar.top)
                    await holds([h], true)
                    if await remade(h, toolbar: true, frame: bar.frame) {
                        // (Seen again as soon as it's drawn there, all but where the browser's own menu comes.)
                        if let coverColor { uncovers(h, but: coverColor) }
                        await readTop(h)
                        if visible.count > 1 { look(); await returning?.value } // (all of the split in its place first)
                        // (Its browser's main window: made as another one closed, it isn't by itself. macOS gives the keys to that one as
                        // the menu and the panel close, and a page out of sight stood over it each time, 2026-12-26.)
                        await h.ax.makeMain(pid: pid, window: h.window)
                        lent?.opens = true
                        let menu = await press(h.window), pressed = menu != nil
                        // (The browser's own menu, there for a moment on the way: gone before the page is seen again.)
                        let t1 = sys.now()
                        while let menu, menu > 0, sys.now() - t1 < 0.2, sys.bounds(window: menu) != nil, hangs(from: h.window, of: pid)?.number == menu { await sys.sleep(0.008) }
                        if pressed { uncovers(h) } // (else it goes again at once, covered once more)
                        note("\(h.id): its browser's toolbar in for \(pressed ? "a press" : "a press that wasn't taken") in \(ms(t0)) ms, \(Int(h.top)) pt above the page")
                        lent?.pressed = pressed
                        c.resume(returning: pressed)
                        if let menu { await whileOpen(h, asks, menu: menu, waits: waits) }
                        lent?.opens = false
                        if lent?.hung != nil { lent?.hung = nil; hungChanged(h.window) }
                    } else {
                        uncovers(h)
                        count("no toolbar came")
                        c.resume(returning: nil)
                        if h.copy == copy { return tops(h, popup) }
                    }
                    // (A pane opened for it goes back once the toolbar is out: its window would lie over the one below meanwhile.)
                    if room, visible[h.id] == nil { widens?([:]) }
                    await untilShown { hosts[h.id] === h && sys.processRuns(pid: pid) }
                    // (Refused or not answered: its toolbar would stay in it, drawn over.)
                    let t2 = sys.now()
                    for again in 0..<3 where hosts[h.id] === h && !quitting && sys.processRuns(pid: pid) {
                        if again > 0 { await sys.sleep(0.3) }
                        await holds([h], false)
                        if await remade(h, toolbar: false, top: popup) { keysBack(h); return note("\(h.id): its browser's toolbar out again in \(ms(t2)) ms") }
                    }
                    if hosts[h.id] === h { count("a toolbar kept"); note("\(h.id): its browser's toolbar is still in its window") }
                }
            }
        }
    }
    // A split's pane smaller than its browser makes a window with its toolbar: it opens to fit before that comes, or the window
    // would lie over the pane beside or below it, and the page be held by too little (it's told by how much lower it gets: in a
    // pane 296 pt high 35 pt too few, 2026-12-26). (With a side panel in it later, more: known by then, `learnFloor`.)
    private func makesRoom(_ h: Host, _ bar: Bar) async -> Bool {
        guard visible.count > 1, !h.card, let page = h.target.itemPage, let item = page.item, let was = h.rect, let least = HostTarget.itemBrowser(page.browser)?.barred else { return false }
        let usual = (h.top, h.frame)
        (h.top, h.frame) = (bar.top, bar.frame)
        let lacks = least.height - aim(h).height
        (h.top, h.frame) = usual
        let need = CGSize(width: least.width, height: lacks > 0 ? was.height + lacks : 0)
        widens?([item: need])
        guard was.width < need.width || was.height < need.height else { return true }
        let t0 = sys.now()
        while h.rect == was, sys.now() - t0 < 0.25 { await sys.sleep(0.008) }
        _ = await serial {}
        return true
    }
    // What's on those pages stays in its place on the screen as their toolbar comes in over them, or goes: their copies tell
    // them before it does (extension/background/hold.ts). One too busy to hear isn't waited for: it moves with its window.
    func holds(_ pages: [Host], _ on: Bool) async {
        guard let holdPage else { return }
        let its = pages.compactMap { h in h.copy.map { (profile: h.target.copyWindow?.profile, copy: $0) } }, t0 = sys.now()
        var left = its.count
        for one in its { Task { _ = await holdPage(one.profile, one.copy, on); left -= 1 } }
        while left > 0, sys.now() - t0 < 0.2 { await sys.sleep(0.004) }
    }
    // As long as something hangs from its window, or lies beside its page there (an extension's side panel).
    private func whileOpen(_ h: Host, _ asks: Turns, menu: Int, waits: Double) async {
        var opened = false, alpha = 0.0, beside = false, mine = shown == h.id, t = sys.now(), last: Int?, came = 0.0, edge: CGVector?, asked = sys.now()
        func goes() -> Bool { lent?.shuts != true && hosts[h.id] === h && visible[h.id] != nil && !asks.waits && !quitting && !hidden && sys.processRuns(pid: h.pid) }
        while goes() {
            let its = hangs(from: h.window, of: h.pid)
            // (The menu gone, by a pick in it or without one: what it opens may still come.)
            if let its, its.number != menu, !opened { opened = true; lent?.opens = false; look() } else if its?.number == menu { t = sys.now() }
            if let its, its.number != last { (last, alpha, came, edge) = (its.number, 0, sys.now(), nil) }
            // (Fading as it closes: shut before it's gone, or the toolbar is seen there.)
            // (A panel is its page, the edge round it left out, as soon as the page is there. The menu, and one with no edge of
            // its own, is all of its window, its corners round.)
            if let its, its.number != menu, edge == nil, sys.now() - came < 2, let page = await h.ax.panelPage(pid: h.pid, window: its.number) { edge = CGVector(dx: page.minX - 0.5, dy: page.minY - 0.5) } // (but its line)
            let open = its.flatMap { its -> HostHung? in
                guard its.alpha >= alpha - 0.01 else { return nil }
                var rect = its.bounds
                if let edge { rect = CGRect(x: rect.minX + edge.dx, y: rect.minY + edge.dy, width: rect.width - 2 * edge.dx, height: rect.height - edge.dy) }
                // (A panel begins a little over the page's top: the toolbar's foot was seen there, a dark line for two frames after it.)
                if its.number != menu, let page = sys.bounds(window: h.window).map({ $0.minY + h.top }), page > rect.minY, page - rect.minY <= 16 {
                    rect = CGRect(x: rect.minX, y: page, width: rect.width, height: rect.maxY - page)
                }
                return HostHung(rect: rect, radius: edge == nil ? 12 : 0)
            }
            alpha = its == nil ? 0 : max(alpha, its!.alpha)
            if lent?.hung != open { lent?.hung = open; hungChanged(h.window) }
            // (A press in the split's other pane, taken for that one: what's open here closes, as at one in its own page.)
            if shown == h.id { mine = true } else if mine, !beside { return }
            // (No panel but a tab of its own, in the page's place: into a window of its own at once, not once a panel has had
            // its time to come. A side panel: seen at once too, its page's new frame with it.)
            if its == nil, beside || opened || sys.now() - asked > 0.1 {
                let now = await toolbarNow(h)
                asked = sys.now()
                if !opened, now?.behind == true { return }
                beside = isBeside(now)
                if !beside, opened || sys.now() - t > waits { return }
                if beside { await frames(h, now) }
            }
            await sys.sleep(beside ? 0.4 : 0.03)
        }
    }
    private func toolbarNow(_ h: Host) async -> HostToolbarWindow? {
        guard let item = h.target.itemPage?.item else { return nil }
        return await itemToolbar?(h.target.copyWindow?.profile, item, nil, nil, false)
    }
    private func isBeside(_ now: HostToolbarWindow?) -> Bool {
        guard let page = now?.page, let all = now?.window.bounds else { return false }
        return page.width < all.width - (lent?.side ?? 0) - 60
    }
    // How much there is above its page, more with the person's bookmarks shown, and beside it. (Before anything's pressed there.)
    private func readTop(_ h: Host) async {
        guard let now = await toolbarNow(h), let page = now.page, let all = now.window.bounds else { return }
        let less = all.width - page.width
        lent?.side = less > 2 * Self.framed ? less : 0
        // (Edge has a frame round its page there, as wide at its foot as at its sides.)
        let frame = less > 2 * Self.framed ? h.frame : max(0, (less / 2).rounded()), top = (all.height - page.height).rounded() - frame
        guard frame <= Self.framed, (60...200).contains(top), top != h.top || frame != h.frame else { return }
        (h.frame, bars[h.pid]) = (frame, Bar(top: top, frame: frame))
        if h.top == top { boundsChanged?(h.window) } else { tops(h, top) }
        _ = await serial { await place(h) }
    }
    // Beside a side panel Chrome has one too, round both: seen by its foot, what's above the page as it was.
    private func frames(_ h: Host, _ now: HostToolbarWindow?) async {
        guard let page = now?.page, let all = now?.window.bounds, case let frame = (all.height - page.height).rounded() - h.top, (0...Self.framed).contains(frame), frame != h.frame else { return }
        h.frame = frame
        boundsChanged?(h.window)
        _ = await serial { await place(h) }
    }
    private static let framed: CGFloat = 12 // no browser's is more
    private func tops(_ h: Host, _ top: CGFloat) {
        guard h.top != top else { return }
        h.top = top
        if visible[h.id] != nil { boundsChanged?(h.window) }
    }
    // The other kind of window round its page, in its last one's place. (`top`: what's above its page there, known from then on.)
    private func remade(_ h: Host, toolbar on: Bool, top: CGFloat? = nil, frame: CGFloat = 0) async -> Bool {
        guard let item = h.target.itemPage?.item else { return false }
        let pid = h.pid, old = h.window, was = (h.top, h.frame), profile = h.target.copyWindow?.profile, there = Set((sys.serverWindows(pid: pid) ?? []).map(\.number))
        // (Its browser takes the old window away 30 to 60 ms from now, the new one is there 30 ms after that, and its page drawn
        // in it a frame or two later: its own plain colour over it meanwhile, as a tab that's coming to the front has.)
        coverColor = visible[h.id] == nil ? nil : await toolbarNow(h)?.color
        if let coverColor { coverTurn += 1; covers?(old, coverColor, nil) }
        lent?.remaking = h.id
        defer {
            lent?.remaking = nil
            // (Its toolbar in: `overBrowserToolbar` does.)
            if !on { uncovers(h) }
        }
        if let top { h.top = top }
        h.frame = frame
        let at = aim(h)
        (h.top, h.frame) = was
        // (The keys gone to another app by then, or to the split's other pane, which closed what was open: they stay there.)
        guard let made = await itemToolbar?(profile, item, on, at, shown != h.id || !on && !isFront(pid)) else { return false }
        guard made.window.id != h.copy else { h.frame = frame; if let top { tops(h, top) }; return true } // (that way already)
        let t = sys.now()
        var number: Int?
        while number == nil, sys.now() - t < 2, sys.processRuns(pid: pid), !quitting {
            number = newWindow(pid, besides: there, near: made.window.bounds)
            if number == nil { await sys.sleep(0.004) }
        }
        guard hosts[h.id] === h else { // (its row closed meanwhile)
            leaving.append(Leaving(profile: profile, copy: made.window.id, pid: pid, window: number))
            closeLeaving()
            return false
        }
        h.copy = made.window.id
        redrawn = drawn(h)
        guard let number else { note("\(h.id): its window \(old) made again, not seen"); return false }
        let window = await h.ax.window(pid: pid, number: number) ?? HostWindow(number: number, fullScreen: false)
        (h.window, h.listed, h.resizable, h.asked, h.kept, h.buttonsKnown, h.madeAt) = (number, nil, window.resizable, nil, nil, false, sys.now())
        if let top { h.top = top }
        h.frame = frame
        count("a page's window made again")
        await comesIn(h)
        if shown != h.id { if visible[h.id] == nil { restack?() }; if !visible.isEmpty { raiseShown(anyway: true) } }
        return true
    }
    // `but`: that colour left where the browser's Extensions menu comes, at the page's top right.
    private func uncovers(_ h: Host, but color: NSColor? = nil) {
        coverTurn += 1
        let turn = coverTurn, redrawn = redrawn
        Task { await redrawn?.value; if turn == coverTurn { covers?(h.window, color, color == nil ? nil : Self.menuRoom) } }
    }
    private static let menuRoom = CGSize(width: 560, height: 640) // (Chrome's with six extensions: 448 by 475)
    // Its page drawn in the window just made, by its own word: a heavy one takes longer. (None, where no script runs: some 70 ms.)
    private func drawn(_ h: Host) -> Task<Void, Never> {
        Task {
            let t0 = sys.now()
            if let holdPage, let copy = h.copy, await holdPage(h.target.copyWindow?.profile, copy, nil) { return }
            let left = 0.07 - (sys.now() - t0)
            if left > 0 { await sys.sleep(left) }
        }
    }
    // The copy's own id of a page's window.
    func copyWindow(of number: Int) -> Int? { hosts.values.first { $0.window == number }?.copy }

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
