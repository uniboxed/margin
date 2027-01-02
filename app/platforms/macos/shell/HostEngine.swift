// The host engine (docs/WINDOWED-HOSTING.md). Margin and the apps it shows are ordinary windows on one Desktop, Margin's
// own: an app's window lies between Margin's base (the page's ground) and Margin's panel (the UI, one level up, with a
// hole where the page is). No full screen and no tiles. Of Spaces it knows which one is Margin's, and tells every app it
// holds to keep to it.
//
// - Open: the app started with no Dock icon, its window found and set over the page area by Accessibility, `crop` points
//   larger on each side than the hole, so its own edge and corners are under Margin's panel.
// - Switch: the app's window raised. The one shown before stays where it is, under Margin's base.
// - A pick given up while its app still starts leaves that app to finish in the background, kept for its next pick.
// - Each app is asked through its own Accessibility queue: a busy one never holds the others.
// - A web page is a Safari window of Margin's own, with no toolbar of Safari's: HostSafari.swift. Chrome's and Edge's are
//   popups of theirs, a title bar and no more: HostBrowser.swift.

import AppKit

final class HostEngine {
    struct Options {
        var windowPlaceWait = HostCore.wait("windowPlaceWait", 0.6)
        var placeSettle = HostCore.wait("placeSettle", 0.1)
        var tolerance: CGFloat = CGFloat(HostCore.wait("tolerance", 1))
        var every = HostCore.wait("every", 0.02)
        var windowWait = HostCore.wait("windowWait", 12.0)
        var personWindowWait = HostCore.wait("personWindowWait", 2.0)
        var serverAfter = HostCore.wait("serverAfter", 3.0)
        var unhideWait = HostCore.wait("unhideWait", 0.5)
        var reopenAfter = HostCore.wait("reopenAfter", 1.5)
        var reopenWait = HostCore.wait("reopenWait", 2.0)
        var quitWait = HostCore.wait("quitWait", 6.0)
        var lookEvery = 0.05
        var launchWait = HostCore.wait("launchWait", 10.0)
        var privateSettle = 0.6 // two new windows at once, one of them maybe a private one: told apart by then, or neither is taken
        var safariFirstWindow = 3.0 // the one Safari opens as it starts: waited for this long before its menu is asked for a private one
        var unaskedAfter = 0.5 // a browser's window nobody asked for stands this long before it's looked at
        var unlinkedAfter = 15.0 // ...and this long with none of its browser's copies linked: nobody to say whose it is
        var leftAfter = 6.0 // ...and a private page's this long, for its row to come, before it has one of its own
        var startWindowWait = 30.0 // the window a browser starts with, open for its copy to link: no longer
        var togetherWait = 1.5 // a split's windows are shown together for so long, then those that are there
        var frontWait = 1.5 // a window asked to the front is there by then
        var nextWindowWait = 3.0 // a window gone while its app starts (a splash): its next one by then
        var safariBundle = safariIdentifier
        var safariBareArguments: () -> (arguments: [String]?, why: String) = { (nil, "not asked for") }
        var browserArguments: (String) -> [String] = { _ in [] } // what a browser is started with, read as it starts (by its id)
        var safariBareRepair: @Sendable ([String], Bool) -> [String] = { _, _ in [] }
        // (Its windows appear in place in one go: macOS grows and fades each in for ~0.25 s, and an app's first open showed it
        // half see-through in the page, 2026-12-23. AppKit's own setting, for this run of the app alone.)
        // (The last: System Settings' "Tint window background with wallpaper color" off, for that app alone. On Margin's Desktop the
        // wallpaper is behind nothing, and every sidebar was in its orange, 2026-12-24.)
        var appArguments = ["-NSDisableAutomaticTermination", "YES", "-NSAutomaticWindowAnimationsEnabled", "NO", "-AppleReduceDesktopTinting", "YES"]
        // (A browser's windows drawn with square corners, for this run of it alone, so that nothing of a page has to lie out of
        // sight under Margin's panel: AppKit's own radius of a titled window, an undocumented default. 0 is taken as none
        // given. Chromium reads a word without a dash as an address, and with no window at its start opens none. Where macOS
        // doesn't take it the windows are round, seen by `rounded`, and covered as before.)
        var squareArguments = PublicOnly.on ? [] : ["-NSConvolutionOverride1", "0.01"]
        var lifts = PageLift.on // a page's title bar really out of its page, past the line macOS keeps windows below (PageLift.swift)
    }
    struct QuitApp: Equatable { let app: HostApp; let byMargin: Bool }
    enum KeyWindow: Equatable { case hosted(HostID), other(Int), unread }
    enum Phase: Equatable { case shown, parked }

    // An app held: its window, and where it was last asked to be.
    final class Host {
        let id: HostID
        let target: HostTarget
        let app: HostApp
        let byMargin: Bool // started by this Margin (quit with it); else the person's own, given back as it was
        let ax: HostAX
        var window: Int
        var inFull = false // left in a full screen of its own, a film's (`leavesFull`)
        var leaves: Task<Void, Never>? // watched for a full screen of its own, just started, and taken out of it (`leavesFull`)
        var resizable: Bool
        var phase: Phase = .parked { didSet { if phase == .parked { flat = false } } }
        var rect: CGRect? // its pane (nil: the page area)
        var asked: CGRect?
        var original: CGRect? // the person's app: its frame before
        var cameFrom: UInt64? // ...and the Desktop it was on
        var floor: CGSize? // the smallest it took, once it refused less
        var least = CGSize.zero // ...its window's own size then (0: it takes what it's given)
        var small = false // it kept a size of its own, smaller than its page: in the middle of it, and a drag isn't followed
        var kept: (want: CGRect, got: CGRect, at: Double)? // where it ended the last time, not filling the place asked for
        var off: CGRect? // (off its place there and put back once: `poll`)
        var refused = 0 // frames in a row its app answered with an error
        var before: (want: CGRect, size: CGSize?)? // the size it had as its place was first asked for
        var later: Task<Void, Never>?
        var quiet = 0.0 // its own moves heard before this are Margin's asks landing
        var sizing = 0.0 // its app is sizing it until then
        var ownSizes: [Double] = [] // times it changed its own size lately
        var zoomedAt = -10.0 // a double click in its title bar went on to it
        var writing = false, again = false // a drag's frame writes: one at a time, the newest next
        var looking: Task<Void, Never>?
        let openedAt: Double
        // A web page's: its profile's copy's own id of its window, how much of the window is above its page (its title bar,
        // under Margin's toolbar), and whether Safari's toolbar is out of it for good (HostSafari.swift).
        var copy: Int?
        var top: CGFloat = 0
        var bare = true
        var toolbar = false // ...or in it all the same: how much is above its page changes with its row of tabs (`keepsTops`)
        var madeAt = -10.0 // when its window was last made again (a new one has the keys by itself)
        var popupTop: CGFloat? // a page of Chrome's or Edge's: that of its popup, its window having had their toolbar
        var frame: CGFloat = 0 // what's round its page on the other three sides there: Edge's own frame, with its toolbar, or Chrome's round a side panel
        var rounded = true // its window has macOS's round corners and the light line round it (read as it's first placed)
        var cornersRead = false
        var keyed = false // its page given its window's keys once (a new window has them elsewhere)
        var listed: String? // the link its copy's list of windows had it in (a copy started again numbers them anew)
        var buttonsKnown = false
        var mindedUntil = 0.0, minded = false // its bounds read off the main thread until then (`minds`)
        var over: [Int] = [] // its app's other windows that lay over it as it went out of sight, the front one first
        var cut = 0, cutAt = 0.0 // macOS made it lower than asked (what it keeps clear for the Dock): how often, and when last
        var flat = false, drops: [Double] = [] // its title bar didn't stay out of its page: covered there, till it's tried again (`staysFlat`); and when it came down by itself
        // (Its windows are drawn by a browser's engine. Read once: a folder looked into.)
        lazy var web = StayPut.isWeb(bundle())
        var bundle: () -> URL? = { nil }
        init(id: HostID, target: HostTarget, app: HostApp, byMargin: Bool, ax: HostAX, window: HostWindow, at: Double) {
            (self.id, self.target, self.app, self.byMargin, self.ax, self.window, resizable, openedAt) = (id, target, app, byMargin, ax, window.number, window.resizable, at)
        }
        var pid: pid_t { app.pid }
        var safariWindow: Int? { copy }
        var isSafari: Bool { if case .safariWindow = target { true } else { false } }
        var isPage: Bool { target.copyWindow != nil || isPrivate } // a browser's window, one of several of its
        var isPrivate: Bool { target.privateBrowser != nil } // ...of its own making, whole, in its place as an app's is (HostPrivate.swift)
        var unasked = false // ...one nobody asked Margin for: it can't tell that it's private, so it never says so
        // As its row calls it (margin-core session/private.rs `Private::name`): never the page's own title.
        var privateName: String? { target.privateBrowser.map { unasked ? "\(Browsers.named($0)?.name ?? $0) Window" : "Private Window" } }
        var paged = false // ...one its copy made for a page of a private window of Margin's own (⇧⌘N): a title bar and nothing else
        var isCopys: Bool { target.copyWindow != nil || paged } // ...made by its copy, its title bar out of sight
        // One of Safari's, a page's or a private one: what holds for that whole browser.
        var ofSafari: Bool { isSafari || target.privateBrowser.flatMap(Browsers.named)?.tabbed == true }
        var role: HostRole? // as it's shown, or was last
        var card: Bool { if let role { role == .card } else { target.copyWindow?.role == .card } } // in a preview's card
        var personApp: Bool { !byMargin }
    }

    // Changes one at a time, in the order asked. Never asked for again from inside its own.
    final class Turns {
        private(set) var held = false
        private var waiting: [CheckedContinuation<Void, Never>] = []
        var waits: Bool { !waiting.isEmpty } // another is held up by the one under way
        func take<T>(_ body: () async -> T) async -> T {
            if held { await withCheckedContinuation { waiting.append($0) } } else { held = true }
            defer { if waiting.isEmpty { held = false } else { waiting.removeFirst().resume() } }
            return await body()
        }
    }

    static let crop: CGFloat = 4
    static let titleBand: CGFloat = 33 // a page's window's title bar and the line under it (`title`): what a stacked one needs above it
    // A page of Safari's reaches under Margin's panel only as far as hides its window's corner and edge line there, for what
    // lies under it is lost to the page: `side` points at its sides, and as many at its lower edge as the page area's own
    // corner of radius `r` asks for (5 for Arcadia's 6.25; a square one 8).
    // (`corner`: what's see-through from its window's left edge, in points, each half point up from its lower edge: read
    // from a picture of the window alone, macOS 27.3, 2026-12-23.)
    static let side: CGFloat = 2
    static let line: CGFloat = 1 // a square window: the light line alone, along its every edge
    private static let corner: [CGFloat] = [17.5, 12.5, 10.5, 9, 8, 7.5, 6.5, 6, 5.5, 5, 4.5, 4, 3.5, 3, 3, 2.5, 2, 2, 1.5, 1.5, 1.5, 1, 1, 1, 1] + Array(repeating: 0.5, count: 10)
    static func low(radius r: CGFloat) -> CGFloat {
        for low in 2..<17 where (0..<(17 - low) * 2).allSatisfy({ i in
            let up = CGFloat(i) / 2, own = up < r ? r - (r * r - (r - up) * (r - up)).squareRoot() : 0
            return corner[low * 2 + i] <= side + own
        }) { return CGFloat(low) }
        return 17
    }
    static let hideFromDockKey = "hideAppsFromDock"
    static func browserName(_ browser: String) -> String { HostTarget.itemBrowser(browser)?.name ?? browser }

    var options: Options
    let sys: HostSystem
    private let marker: URL?
    let own: Int32
    private let observation: HostObservation?
    var hosts: [HostID: Host] = [:]
    private(set) var visible: [HostID: HostVisible] = [:]
    private(set) var shown: HostID? {
        didSet {
            guard shown != oldValue, visible.count > 1 || !round.isEmpty else { return }
            if visible.count > 1, roundOf == marginWindow, let old = oldValue, let h = hosts[old], visible[old] != nil, sys.commandKey(within: 0.5) { round.append(h.window) } else { round = [] }
            roundOf = marginWindow
        }
    }
    private(set) var marginWindow = 0
    // What's parked in a part of the page keeps to that part, whoever says where the page is now. (A pick set the page without
    // it, and a page made ahead came out 74 points too wide after a few, 2026-12-24.)
    private(set) var placement = HostPlacement.zero {
        didSet {
            if placement.display != oldValue.display { turning ? displaysChanged() : onDisplay(from: oldValue.display) }
            let was = oldValue.page, now = placement.page
            guard was != now, was.width > 0, was.height > 0 else { return }
            for h in hosts.values where h.phase == .parked {
                guard let r = h.rect else { continue }
                h.rect = CGRect(x: now.minX + (r.minX - was.minX) * now.width / was.width, y: now.minY + (r.minY - was.minY) * now.height / was.height,
                                width: r.width * now.width / was.width, height: r.height * now.height / was.height)
            }
        }
    }
    // ---- what's in view on Margin's other Desktops ----
    //
    // Each of Margin's windows has a Desktop of its own (OwnDesktop `all`), and what it shows stays in view there. What's said
    // here of what's shown is of one of them alone, the window's in use (`desk`): `visible`, `shown`, Margin's window, its page
    // area. What the others show is kept as it was left, and is what's shown again as the person is back there (`turn`). Nothing
    // is done to it meanwhile: it's never hidden, never put under Margin's base, never asked to the front.
    private struct Stage {
        var visible: [HostID: HostVisible], shown: HostID?, window: Int, placement: HostPlacement
        var beside: Set<pid_t>, tucked: Set<pid_t>
        var changed = false // one of its windows went, or is another one by now: its Margin window doesn't know yet
    }
    private(set) var desk = 0
    private var stages: [Int: Stage] = [:]
    private var turning = false // (`placement`: another page area by that, not a display that changed)
    private var untold: Bool? // turned, and the session not on it yet (`tells`); true: with something to say
    private var asksHere: [pid_t: Double] = [:] // browsers asked for a window for this Desktop, and when
    private var forgotten: [Int] = [] // windows that were Margin's, their pages in others by now, till they're closed (`forget`)
    var ownDesktops: (() -> [Int: UInt64])? // Margin's own Desktops, by number
    var inUseThere: ((Int) -> Void)? // that window of Margin's is in use now, by what it shows, on another display
    var deskInUse: (() -> Int)? // the number of the one whose window is in use
    var turnedThere: (() -> Void)? // turned: what's shown there can have the keys
    // The person is on another one by now, the turn to it still to come: brought in front, a page of the one left had macOS go
    // back there (⌘N, 2026-12-30).
    private var isLeft: Bool { deskInUse.map { $0() != desk } == true }
    private var apart: Set<HostID> { stages.values.reduce(into: []) { $0.formUnion($1.visible.keys) } }
    var pidsApart: Set<pid_t> { stages.isEmpty ? [] : Set(apart.compactMap { hosts[$0]?.pid }) }
    private func stage(of id: HostID) -> Int? { stages.first { $0.value.visible[id] != nil }?.key }
    private func placement(of h: Host) -> HostPlacement { stages.isEmpty ? placement : stage(of: h.id).flatMap { stages[$0]?.placement } ?? placement }
    func isOwn(_ space: UInt64) -> Bool { space != 0 && (space == ownDesktop?() || ownDesktops?().values.contains(space) == true) }
    // macOS moves all of a process's windows to another Desktop, or none (docs/PRIVATE-APIS.md). So one with windows in view on
    // two of Margin's is kept to none of them: each stays where it is, and a new one comes up on the Desktop shown (0).
    private func desks(of pid: pid_t) -> Set<Int> {
        var its = Set(stages.filter { $0.value.visible.keys.contains { hosts[$0]?.pid == pid } }.keys)
        if asksHere[pid].map({ sys.now() - $0 < 10 }) == true || visible.keys.contains(where: { hosts[$0]?.pid == pid }) { its.insert(desk) }
        return its
    }
    private func home(of pid: pid_t, else other: Int? = nil) -> UInt64 {
        let here = ownDesktop?() ?? 0
        guard let all = ownDesktops?(), all.count > 1 else { return here }
        let its = desks(of: pid)
        return its.count > 1 ? 0 : (its.first ?? other).flatMap { all[$0] } ?? here
    }
    // A browser about to be asked for a window, which is to come up on this Desktop.
    func comesUpHere(_ app: HostApp, _ still: () -> Bool) async {
        guard let all = ownDesktops?(), all.count > 1, !(roams && app.pid == safari?.app.pid) else { return }
        asksHere[app.pid] = sys.now()
        let to = home(of: app.pid)
        _ = sys.assign(app, to: to)
        while to == 0, desktopAway, still(), sys.processRuns(pid: app.pid) { await sys.sleep(0.05) }
        asksHere[app.pid] = sys.now()
    }
    // A browser out of hiding: on this Desktop. Hidden since it was started on another one of Margin's, its windows came in there over the app
    // in view, with no Margin in front there to come in under, and it had the keys as the person was back (2027-01-01).
    func comesOutHere(_ app: HostApp, _ still: () -> Bool) async {
        guard sys.isHidden(pid: app.pid) == true else { return }
        await comesUpHere(app, still)
        _ = sys.unhide(pid: app.pid)
        let t = sys.now()
        while sys.isHidden(pid: app.pid) == true, sys.now() - t < options.unhideWait { await sys.sleep(0.01) }
    }
    // (The person went to another one just then, and it came up there: it can't be brought here alone.)
    func cameUpHere(_ window: Int) -> Bool {
        guard let all = ownDesktops?(), all.count > 1, let its = sys.spaces(window: window), !its.isEmpty, let here = all[desk], !its.contains(here) else { return true }
        return !all.values.contains(where: its.contains)
    }

    // To another of Margin's Desktops, whose window is the one in use now.
    func turn(to n: Int, marginWindow w: Int) async {
        guard n != desk, !quitting else { return }
        await returning?.value
        await serial {
            guard n != desk, !quitting else { return }
            let t0 = sys.now(), was = desk
            letGo()
            (relaying, following, lately) = (nil, false, [:])
            for task in [settling, parking, uncovering, commandWatch, overThere, agreeing] { task?.cancel() }
            letThrough([])
            letInFront(nil)
            saysFull(false)
            for h in visible.keys.compactMap({ hosts[$0] }) where h.leaves == nil && !h.inFull && inOwnFull(h) { h.inFull = true }
            var left = Stage(visible: visible, shown: shown, window: marginWindow, placement: placement, beside: beside, tucked: tucked)
            // (On every stage it's on every Desktop too: hidden, while its own isn't shown, as `onSpace` has it.)
            var goes: Set<pid_t> = []
            let starts = beside.filter { starting[$0] != nil }
            if hides, sys.marksStages, desktopAway {
                goes = beside.subtracting(pidsApart).filter { pids.contains($0) && starting[$0] == nil && sys.isHidden(pid: $0) == false }
                left.tucked.formUnion(goes)
                beside = starts
                stays?()
            }
            let it = stages.removeValue(forKey: n)
            if !visible.isEmpty { stages[was] = left }
            turning = true
            round = []
            (desk, marginWindow) = (n, w)
            visible = (it?.visible ?? [:]).filter { hosts[$0.key] != nil }
            if let p = it?.placement { placement = p }
            shown = it?.shown.flatMap { visible[$0] == nil ? nil : $0 } ?? visible.max { $0.value.z < $1.value.z }?.key
            turning = false
            (beside, tucked) = ((it?.beside ?? []).union(starts), it?.tucked ?? [])
            (elsewhere, swiped, isHere, swipes, stageWatch) = (false, false, true, swipes + 1, stageWatch + 1)
            (pickedAway, inPlace, leftTo, absent, unders, seconds, small, out) = (nil, nil, nil, [], [], [], [], [])
            mends = (0, -10, -10)
            strays.tries = 0
            changedAt = sys.now()
            let its = visible.keys.compactMap { hosts[$0] }
            untold = its.isEmpty ? nil : it?.changed == true || its.count != it?.visible.count
            staysPut()
            for h in its { h.phase = .shown; comesHere(h) }
            expects?(its.map(\.window))
            if !goes.isEmpty { await hide(true, goes) }
            if !hidden, case let back = Set(its.map(\.pid)).subtracting(tucked).filter({ sys.isHidden(pid: $0) == true }), !back.isEmpty { await hide(false, back) }
            asleep.subtract(its.map(\.pid))
            onSpace(here: !desktopAway)
            count("turned to another of Margin's Desktops")
            if !its.isEmpty { turnedThere?() }
            note("to Margin's window \(w) on another Desktop (\(n)): \(shown.map { "\($0) shown there" } ?? "nothing shown there"): \(ms(t0)) ms")
        }
        let since = changedAt
        Task {
            // (Come to by a swipe, macOS has made one of its apps the front one, its keys maybe with none of its windows here.)
            for wait in [0.05, 0.25] {
                await sys.sleep(wait)
                guard desk == n, changedAt == since, !desktopAway else { continue }
                if let f = inFront, visible.keys.contains(where: { hosts[$0]?.pid == f }) { await rekey(f) }
            }
            if desk == n { tells() }
        }
    }
    // What's shown there said to its Margin window, once the session works on that one: as it asks for its place, or a moment later.
    private func tells() {
        guard let news = untold else { return }
        untold = nil
        if news { say(several: true) } else { look() }
        // (Made again as the person went, its browser's toolbar in it, it came up on the other Desktop.)
        for h in visible.keys.compactMap({ hosts[$0] }) where !cameUpHere(h.window) {
            note("\(h.id): its window is on another of Margin's Desktops, with others in view there: not shown here")
            h.phase = .parked
            gone(h.id)
            emit(.unshown(h.id))
        }
    }
    // Whether Margin's Desktop in use is the one shown, after a change from one of Margin's own to another.
    func spaceShown() {
        guard !stages.isEmpty || desk != 0, marginWindow != 0, case let here = !desktopAway, here != isHere, !hidden, !quitting else { return }
        onSpace(here: here)
    }

    // What's in view on another of Margin's Desktops isn't any more: its window has something else, or closes.
    func leave(desk n: Int) async {
        guard n != desk else { return await parkShown(why: "its Margin window left") }
        await serial {
            let it = stages.removeValue(forKey: n)
            if let it {
                let its = it.visible.keys.sorted { $0.raw < $1.raw }.compactMap { hosts[$0] }
                note("no longer in view on another Desktop (\(n)): \(its.map(\.id))")
                for h in its { h.phase = .parked; emit(.parked(h.id)) }
            }
            // (Taken away by the person: its windows are where macOS put them, those behind what was in view too, the person's Desktop maybe.)
            if let all = ownDesktops?(), !all.isEmpty, all[n] == nil { for h in hosts.values where stage(of: h.id) == nil { comesHere(h) } }
            if it != nil, hides { tidyStages() }
        }
        restack?()
    }
    // Its Desktop is about to go: what lies on it goes to the other one's first, or macOS puts it on the one beside, the person's maybe.
    func clears(_ n: Int, to next: Int) {
        guard let all = ownDesktops?(), let space = all[n], let to = all[next], space != to else { return }
        for app in apps where !(roams && app.pid == safari?.app.pid) {
            guard (sys.serverWindows(pid: app.pid) ?? []).contains(where: { sys.spaces(window: $0.number)?.contains(space) == true }) else { continue }
            let its = desks(of: app.pid).subtracting([n])
            guard its.count < 2 else { note("\(app.bundleId): in view on two other Desktops: left on the one that goes"); continue }
            _ = sys.assign(app, to: 0)
            _ = sys.assign(app, to: its.first.flatMap { all[$0] } ?? to)
        }
    }
    // Whether its window can be shown on that one: it's there, or comes, nothing in view on another one going along.
    func comesAlong(_ id: HostID, to n: Int) -> Bool {
        guard let h = hosts[id], let all = ownDesktops?(), all.count > 1, let space = all[n] else { return true }
        if sys.spaces(window: h.window)?.contains(space) == true { return true }
        return !(roams && h.ofSafari) && desks(of: h.pid).subtracting([n]).isEmpty
    }
    // No window of Margin's any more, and left where it is: its page is about to be in another one, and its copy closes it then.
    func forget(_ id: HostID) async {
        await serial {
            guard let h = hosts[id] else { return }
            note("\(id): its window \(h.window) let go of, on another Desktop: its page is to be in one here")
            hosts[id] = nil
            forgotten.append(h.window)
            if visible[id] != nil { gone(id) } else { goneThere(id) }
            forget(h)
        }
    }
    // Out of what's in view on another Desktop: the rest of its split stays there.
    private func goneThere(_ id: HostID) {
        guard let n = stage(of: id), var it = stages[n] else { return }
        it.visible[id] = nil
        it.changed = true
        if it.shown == id { it.shown = it.visible.max { $0.value.z < $1.value.z }?.key }
        stages[n] = it.visible.isEmpty ? nil : it
    }
    // An app in front by a window in view on another of Margin's Desktops. With that one shown, on another display, its Margin window is the
    // one in use. Else macOS goes there, and it's that by then. (Not one with a window here as well, its app's or its browser's: no Desktop
    // changes for that, and it's as ever.)
    private func worksThere(_ pid: pid_t, _ window: Int? = nil) -> Bool {
        guard !stages.isEmpty, pidsApart.contains(pid) else { return false }
        let first = window ?? sys.onScreenWindows()?.first { $0.pid == pid && $0.isWindow }?.number
        if let first, let id = hosts.values.first(where: { $0.window == first })?.id, let n = stage(of: id), let w = stages[n]?.window, !isAway(w) {
            // (This one not shown: they're on their way here from there, its app still the front one. Taken for the one in use, that one was again.)
            if !desktopAway { inUseThere?(w) }
            return true
        }
        guard window == nil, !visible.keys.contains(where: { hosts[$0]?.pid == pid }), let here = ownDesktops?()[desk] else { return false }
        return !hosts.values.contains { $0.pid == pid && sys.spaces(window: $0.window)?.contains(here) == true }
    }

    private(set) var quitting = false
    var launched: [pid_t: HostApp] = [:]
    var starting: [pid_t: HostID] = [:] // started, its window not found yet
    var opening: [HostID: Opening] = [:]
    var closing: [String: Task<Void, Never>] = [:]
    var openedOutside: [pid_t: Double] = [:]
    var outsiders: [pid_t: Outside] = [:] // apps not Margin's, on their way to the person's Desktop (HostOutside.swift)
    var outsideFronted: pid_t? // the last of them that came in front
    var forPerson: [pid_t: Int] = [:] // Margin's own browsers in front for the person, and the window that's for, 0: none (`browserForPerson`)
    var personsTurn: (() -> Void)? // one is the person's for now, or Margin's again
    var invited: [String: Double] = [:] // ...that stay on Margin's Desktop, until then (`invites`)
    var outsideSeen: Set<Int> = [] // their windows over Margin that were looked at
    var comesHomeWith: (() -> Void)? // Margin's own shown, where it wouldn't either
    var goesHomeWith: (() -> Void)? // the person's Desktop shown, where macOS didn't go to it by itself
    // Safari (HostSafari.swift): the one Margin started, its start under way, its windows still to be closed by their
    // copies, and the ones opened only to wake a profile.
    var safari: SafariRun?
    var safariStarting: Task<SafariStart, Never>?
    var leaving: [Leaving] = []
    var woken: Woken?
    var ahead: Task<Void, Never>?, aheadAfter = -10.0 // (one that failed: not again before then)
    var back: [HostMarker.Page] = [], cameBack: (([HostMarker.Page]) -> Void)? // the last Margin's pages taken back (`takesBack`)
    // Chrome, Edge and Firefox (HostBrowser.swift): a start under way, and one new window of each at a time.
    var browserStarts: [String: Task<BrowserStart, Never>] = [:]
    var browserAsks: [pid_t: Turns] = [:]
    var bars: [pid_t: Bar] = [:] // what's round a page of that browser's then, as last read
    var lent: Lent? // the page whose window has its browser's toolbar for a moment (`overBrowserToolbar`)
    private var turned = (window: 0, pid: pid_t(0), at: -10.0) // the window ⌘` went on to
    var changedAt = -10.0 // when what's shown last changed
    private(set) var counts: [String: Int] = [:] // what happened, for the tests

    init(system: HostSystem, marker: URL?, options: Options = Options(), pid: Int32 = ProcessInfo.processInfo.processIdentifier, observation: HostObservation? = nil) {
        (sys, self.marker, self.options, own, self.observation) = (system, marker, options, pid, observation)
        system.onAppQuit = { [weak self] pid in self?.appQuit(pid) }
    }

    // ---- hooks (Shell.wire) ----
    var onEvent: ((HostEvent) -> Void)?
    var hostedWindow: ((Int?) -> Void)?
    var hostedWindows: (([HostShownWindow]) -> Void)?
    var hostedClosed: ((Int) -> Void)?
    var loading: ((HostID?) -> Void)?
    var coverDrawn: (() async -> Void)?
    var refreshWindowControls: (() -> Void)?
    var liveFrameLanded: ((Int) -> Void)?
    var others: ((Int?) -> Void)?
    var onAppMinimums: (() -> Void)?
    var onWake: (() -> Void)?
    var hidesFromDock: () -> Bool = { true }
    var recovery: Task<Void, Never>?
    // The small windows links from other apps open in, where the person is (docs/LINK-ROUTING.md), and how many are on their
    // way: Safari's, none of them Margin's.
    var quickWindows: Set<Int> = [] {
        didSet {
            guard quickWindows != oldValue else { return }
            roam()
            smallChanged()
            // (Left for it: `goAway`. Not as Margin quits: what it gave back is among them.)
            if hidden, !quitting, quickWindows.isEmpty { Task { await serial { if hidden, !quitting { await hide(true, goAway) } } } }
        }
    }
    var quickPending = 0 { didSet { if quickPending > oldValue { quickAt = sys.now() }; roam(); smallChanged() } }
    var smallChanged: () -> Void = {}
    var toolbarsMade: () -> Void = {} // Safari's, in every window of its (`makeBare`)
    // (With that window alone, already raised, where there's a call for it: AppKit and Accessibility bring all of its app's, a page made
    // ready ahead over what Margin shows on another display, 2026-12-25.)
    func givesFront(to pid: pid_t, _ window: Int?) -> Bool {
        guard let window, sys.becomesFront(pid: pid, window: window) else { return false }
        sys.takesKeys(pid: pid, window: window)
        return true
    }
    func givesFront(to pid: pid_t) { Task { _ = await sys.accessibility().frontmost(pid: pid) { true } } }
    var quickComes: Bool { quickPending > 0 && sys.now() - quickAt < 15 }
    private var quickAt = 0.0
    var roams = false // Safari is on no Desktop in particular
    var requestSafariWindow: ((String?) async -> HostSafariWindow?)?
    var requestRoleWindow: ((String?, SafariRole) async -> HostSafariWindow?)?
    var requestBrowserWindow: ((String?, String?, SafariRole, Bool) async -> HostSafariWindow?)?
    var browserLinked: ((String) -> Bool)? // a copy of Margin in that browser is linked
    var startWindows: [pid_t: Set<Int>] = [:] // those a browser started with (`ItemBrowser.startsWithWindow`), until they're closed
    // A browser's private windows (HostPrivate.swift): the core's ask of one, and its word for one nobody asked for.
    var requestPrivate: ((HostID, CGRect?) async -> PrivateAsk?)?
    var strayWindow: ((String, CGRect) async -> HostTarget?)?
    var privateDoor: PrivateDoor = PrivateDoorAX()
    var keepsStart: [pid_t: HostID] = [:] // only the request that started this browser may take its first window
    var keptStart: [pid_t: Int] = [:] // ...and that window, once it's there
    var unasked: [Int: (since: Double, tries: Int, next: Double)] = [:]
    // Whether a browser's copies list a window at that place: a normal one then, never a private one. Nil: none said in time.
    var listsWindow: ((String, CGRect) async -> Bool?)?
    // A private page's window that may still be there with nobody to show it (HostPrivate.swift `leftAlone`): what its browser's
    // copies say of the one at that place (how many Margin shows of it), and where one was asked for that never came.
    var leftPrivate: ((String, CGRect, Int) async -> LeftPrivate)?
    var lateAt: [pid_t: CGRect] = [:]
    var privateAt = -10.0 // when the last private window went (`privateLately`)
    var closeSafariWindow: ((String?, Int) async -> Bool)?
    // (A profile, an item; its toolbar in or out, nil: only asked how it is; where; out of sight.)
    var itemToolbar: ((String?, String, Bool?, CGRect?, Bool) async -> HostToolbarWindow?)?
    // (A profile, its copy's id of a window: what's on its page held in its place as its toolbar comes or goes; whether it heard.)
    var holdPage: ((String?, Int, Bool?) async -> Bool)?
    var safariCopyWindows: ((String) -> [(id: Int, bounds: CGRect)]?)?
    var safariCopyLink: ((String) -> String?)? // which run of the copy's that list is from
    var safariLinked: ((String?, @escaping () -> Bool) async -> Bool)? // (false from the second: given up)
    var safariExtensionOff: (() -> Bool)? // why it wasn't: Margin's extension is turned off there
    var pagesAhead: (() async -> (profile: String, window: Int, placement: HostPlacement?)?)? // where the space's next page would open
    var layoutDrawn: (() -> (mark: Int, drawn: () -> Bool)?)?
    var onBare: ((Bool) -> Void)?
    var onKeysHeld: ((HostID?, String, [String]?) -> Void)?

    // ---- one change of what's shown at a time ----
    private let changes = Turns()
    private var held: Bool { changes.held }
    func serial<T>(_ body: () async -> T) async -> T { await changes.take(body) }
    var busy: Bool { held || !opening.isEmpty }
    // What's shown is about to change (an app that goes on opening by itself, nobody waiting for it, changes nothing).
    var switching: Bool { held || opening.values.contains { $0.picks > 0 } }

    func count(_ what: String) { counts[what, default: 0] += 1 }
    func note(_ s: String) { Diagnostics.note("host: " + s) }
    func ms(_ since: Double) -> Int { Int(((sys.now() - since) * 1000).rounded()) }
    func emit(_ e: HostEvent) { onEvent?(e) }
    private func fail(_ id: HostID, _ step: HostStep, _ why: String) -> HostResult {
        count("failed")
        note("\(id): \(step.rawValue) failed: \(why)")
        emit(.failed(id, step, why))
        return .failed(step, why)
    }

    // ---- opening an app: shared by every pick of it, never given up half way ----

    enum Outcome { case ready(Host), failed(HostStep, String) }
    // Margin without the permission it places windows with, which nothing can be opened without; nil: it has it. (From 27.3
    // it's turned on in another place: decisions/2026-12-17-accessibility-prompt-27-3.md.)
    var lacksAccess: HostStep? {
        guard !sys.trusted else { return nil }
        if #available(macOS 27.3, *) { return .protection }
        return .accessibility
    }
    // `wanted`: the newest pick's that waits for it; none waits (`picks`): it finishes by itself, out of sight.
    // `ahead`: nobody's pick, made before one.
    // `closes`: its row was closed meanwhile.
    final class Opening { var outcome: Outcome?; var picks = 0; var wanted: (@MainActor () -> Bool)?; var ahead = false, closes = false }

    private func live(_ id: HostID) -> Host? {
        guard let h = hosts[id], sys.processRuns(pid: h.pid), lent?.remaking == id || sys.bounds(window: h.window) != nil else { return nil }
        return h
    }

    @discardableResult func ready(_ target: HostTarget, rect: CGRect?, takeOutside: Bool, ahead: Bool = false) -> Opening {
        let id = target.id
        let o = opening[id] ?? Opening()
        if let h = live(id) { o.outcome = .ready(h); return o }
        guard opening[id] == nil else { return o }
        opening[id] = o
        o.ahead = ahead
        Task {
            let outcome: Outcome
            if recovery != nil { await recovered() } // (it may be there still, from a Margin that ended)
            if let h = live(id) { outcome = .ready(h) } else {
                if let h = hosts[id] { drop(h); letGo(h) } // (its window or its app gone unheard)
                outcome = switch target {
                case .safariWindow(let profile, let role): await openSafari(id, profile, role, rect: rect, for: o)
                case .browserWindow: await openBrowser(target, rect: rect, for: o)
                case .privateWindow: await openPrivate(target, rect: rect, for: o)
                case .app: await start(target, rect: rect, takeOutside: takeOutside)
                }
            }
            opening[id] = nil
            o.outcome = outcome
            if o.picks == 0 { unveil() } // (else once it's in, `open`)
            // (Its row closed as it started: nothing had closed the app, and it ran on with no row and no Dock icon.)
            if o.closes, o.picks == 0 { return await closeLate(target, outcome) }
            guard o.picks == 0, !o.ahead, case .ready(let h) = outcome else { return }
            await makeBare([h])
            // (It made itself the front app as it came up, over the item picked since: the keys went to it, out of sight.)
            if !h.isSafari, visible[h.id] == nil, !hidden, !quitting, !switching, isFront(h.pid) { frontChanged(h.pid) }
        }
        return o
    }
    private func closeLate(_ target: HostTarget, _ outcome: Outcome) async {
        if case .ready = outcome { return await closeOutOfSight(target.id) }
        if case .app(let bundle) = target { quitUnseen(bundle) }
    }
    // An app Margin started that has no window here, its row closed: it quits, and no late window of its is waited for any
    // more (that one brought the row back). Its process still on its way: as soon as it's there.
    private func quitUnseen(_ bundle: String) {
        let app = launched.values.first { a in a.bundleId == bundle && sys.processRuns(pid: a.pid) }
        if app == nil, let l = late[bundle], l.askedAt != nil { l.closes = true; return }
        late[bundle]?.task?.cancel()
        late[bundle] = nil
        guard let app, closing[bundle] == nil, !hosts.values.contains(where: { $0.pid == app.pid }) else { return }
        note("app:\(bundle): its row closed with no window here: asked to quit")
        let ax = sys.accessibility()
        ends(app, bundle, asks: { await ax.asking(pid: app.pid, window: HostAX.anyWindow) == true })
    }

    // Late: an app Margin asked for whose process or first window came only after the wait was over (a big one's cold start,
    // macOS's question about a new one), or whose last window closed with the next still on its way (a project picked in a
    // welcome window). One that comes after all is taken in, its row shown if it's in front. It lay loose over Margin until
    // its row was picked again, and one whose process came late was "already open outside Margin" for good.
    // (`askedAt`: when it was asked for, its process not there yet. `closes`: its row closed meanwhile. `anew`: it was Margin's
    // and ended by itself then: one that starts itself again, updated, is Margin's too. It has a Dock icon, as whatever is
    // opened so, and only as it comes up on Margin's Desktop: the person's own is opened elsewhere. `shown`: its window before was
    // the one shown, and not closed by hand: the page is empty since, so the next one is shown too unless they've picked something.)
    private final class Late { var task: Task<Void, Never>?; let askedAt: Double?, anew: Bool; var closes = false, shown = false; init(_ t: Double?, _ a: Bool) { (askedAt, anew) = (t, a) } }
    private var late: [String: Late] = [:]
    private func awaitsLate(_ id: HostID, _ bundle: String, askedAt: Double? = nil, anew: Bool = false, shown: Bool = false) {
        late[bundle]?.task?.cancel()
        let l = Late(askedAt, anew), t0 = sys.now()
        l.shown = shown
        late[bundle] = l
        l.task = Task {
            await comesLate(id, bundle, l) { !Task.isCancelled && !quitting && sys.now() - t0 < (anew ? 60 : askedAt == nil ? 120 : 300) }
            if late[bundle] === l { late[bundle] = nil }
        }
    }
    private func endedByItself(_ id: HostID, _ bundle: String, shown: Bool = false) {
        guard !quitting, closing[bundle] == nil else { return }
        awaitsLate(id, bundle, askedAt: Date().timeIntervalSince1970, anew: true, shown: shown)
    }
    private func comesLate(_ id: HostID, _ bundle: String, _ l: Late, while waits: () -> Bool) async {
        while waits() {
            await sys.sleep(0.25)
            guard waits(), hosts[id] == nil, closing[bundle] == nil else { return }
            guard let app = sys.running(bundleId: bundle).first(where: { sys.processRuns(pid: $0.pid) }) else {
                if l.askedAt == nil { return } // (it quit)
                continue
            }
            if launched[app.pid] == nil {
                // (With a Dock icon where Margin starts them with none: the person's, opened by hand meanwhile.)
                guard let askedAt = l.askedAt, let at = app.launchedAt, at >= askedAt - 1, l.anew ? !desktopAway : !hidesFromDock() || sys.policy(pid: app.pid) != .regular else { return }
                note("\(bundle): \(l.anew ? "started itself anew: Margin's still" : "its process is there after all")")
                launched[app.pid] = app
                saveMarker()
                staysHere(app)
            }
            if l.closes { late[bundle] = nil; return quitUnseen(bundle) }
            if shown != nil || switching || desktopAway || !isFront(own) && !isFront(app.pid) { l.shown = false }
            guard opening[id] == nil else { continue } // (picked again: that pick finds its window)
            guard !hidden, HostWindowChoice.candidates(sys.serverWindows(pid: app.pid) ?? [], pid: app.pid, excluded: { quickWindows.contains($0) }, orderedIn: { sys.orderedIn(window: $0) },
                                                       inSpace: { !(sys.spaces(window: $0) ?? []).isEmpty }, hidden: sys.isHidden(pid: app.pid)).contains(where: \.onScreen) else { continue }
            count("a late window taken in")
            note("\(id): a window of its after all")
            if isFront(app.pid) || l.shown, let comesBack, await comesBack(bundle, !isFront(app.pid)) { return }
            ready(.app(bundle), rect: nil, takeOutside: false, ahead: true)
            return
        }
    }

    // Its outcome; nil: another item was picked meanwhile (the app goes on opening by itself).
    // (Given up by itself just as it was picked again: opened again, `again`.)
    private func outcome(_ first: Opening, wanted: (@MainActor () -> Bool)?, again: () -> Opening) async -> Outcome? {
        var o = first
        while true {
            o.wanted = wanted
            o.picks += 1
            o.closes = false
            while o.outcome == nil {
                if quitting || wanted?() == false { o.picks -= 1; return nil }
                await sys.sleep(0.01)
            }
            o.picks -= 1
            if quitting || wanted?() == false { return nil }
            guard case .failed(.superseded, _)? = o.outcome else { return o.outcome }
            o = again()
        }
    }

    private var launching = 0 // apps asked for, their process not there yet
    private func start(_ target: HostTarget, rect: CGRect?, takeOutside: Bool, again: Bool = true) async -> Outcome {
        let id = target.id, t0 = sys.now(), was = inFront
        guard case .app(let bundle) = target else { return .failed(.window, "not an app") }
        if let step = lacksAccess { return .failed(step, "Accessibility is off for Margin.") }
        late[bundle]?.closes = false
        await closing[bundle]?.value
        while !sys.running(bundleId: bundle).isEmpty, sys.running(bundleId: bundle).allSatisfy({ !sys.processRuns(pid: $0.pid) }), sys.now() - t0 < 3 { await sys.sleep(options.every) }
        var byMargin = true, ran = true, app: HostApp
        if let running = sys.running(bundleId: bundle).first(where: { sys.processRuns(pid: $0.pid) }) {
            byMargin = launched[running.pid]?.identifies(running) == true
            guard byMargin || takeOutside else { return .failed(.outside, "\(bundle) is already open outside Margin. Its windows were left in place.") }
            app = running
        } else {
            ran = false
            // (An app reads the keys held as it starts: ⌥ has some ask which library to open, ⇧ others leave their windows out.
            // ⌘ alone, a shortcut's of Margin's, means nothing to them.)
            await letsGo(id, bundle) { $0 != "command" }
            guard !quitting, opening[id]?.closes != true else { return .failed(given.step, given.why) }
            let arguments = HostTarget.itemBrowser(bundle: bundle)?.readsWords == true ? [] : options.appArguments // (they read those as addresses to open)
            let asked = hidesFromDock() ? sys.launchDockless(bundleId: bundle, arguments: arguments, hidden: false) : sys.launchDocked(bundleId: bundle, arguments: arguments, hidden: false)
            guard asked else { return .failed(.launch, "couldn't be started") }
            var found: HostApp?
            let t1 = sys.now(), askedAt = Date().timeIntervalSince1970
            launching += 1
            while found == nil, sys.now() - t1 < options.launchWait { // (Margin quitting too: it's quit with the rest)
                found = sys.running(bundleId: bundle).first { sys.processRuns(pid: $0.pid) }
                if found == nil { await sys.sleep(0.005) }
            }
            launching -= 1
            guard let found else {
                awaitsLate(id, bundle, askedAt: askedAt)
                return .failed(.launch, "didn't start within \(Int(options.launchWait)) s")
            }
            app = found
            launched[app.pid] = app
            saveMarker()
            staysHere(app)
        }
        let pid = app.pid, ax = sys.accessibility(), launchedIn = ms(t0)
        starting[pid] = id
        // (One of the person's: the Desktop it's on, read before it's marked: it's on every one from then on.)
        let from = byMargin ? nil : (sys.serverWindows(pid: pid) ?? []).lazy.filter(\.isWindow).compactMap { self.sys.spaces(window: $0.number) }.first { $0.count == 1 }?.first
        // (Stage Manager puts the window of an app that isn't the active one in its strip: on every stage until it has one.)
        onEveryStage(pid)
        defer { starting[pid] = nil }
        hearsOpens(pid)
        ax.launching(pid: pid, for: options.windowWait)
        let found = await findWindow(pid, ax: ax, opens: id, starts: !ran && !desktopAway, goes: !ran && !desktopAway && goesFull?(bundle) == true, byMargin: byMargin, for: byMargin ? options.windowWait : options.personWindowWait + 3, reopenAfter: ran ? 0.1 : nil) { [self] in
            !hidden && (opening[id]?.picks ?? 0) > 0 && !left(since: was)
        }
        ax.launching(pid: pid, for: 0)
        moves()
        guard let found else {
            let marked = beside.remove(pid) != nil
            if marked { stays?() }
            // (It ran on after its quit, was picked again, and ended after all.)
            if byMargin, ran, again, !quitting, !sys.processRuns(pid: pid) {
                launched[pid] = nil
                note("\(id): ended as it was opened again: started anew")
                return await start(target, rect: rect, takeOutside: takeOutside, again: false)
            }
            // (Its mark off, one of the person's was Margin's Desktop's: back to its own.)
            if !byMargin { if marked { goesHome(app, from) } } else if sys.processRuns(pid: pid), opening[id]?.closes != true { awaitsLate(id, bundle) }
            if isFront(pid), !quitting { await afterLoss() } // (in front with nothing to show: the keys back)
            if byMargin, !sys.processRuns(pid: pid) { launched[pid] = nil; saveMarker(); endedByItself(id, bundle) }
            return sys.processRuns(pid: pid) ? .failed(.window, "showed no window") : .failed(.ended, "quit while it was starting")
        }
        let h = Host(id: id, target: target, app: app, byMargin: byMargin, ax: ax, window: found, at: sys.now())
        h.bundle = { [sys] in sys.bundleURL(pid: pid) }
        h.original = byMargin ? nil : sys.bounds(window: found.number)
        if !byMargin, let space = ownDesktop?(), space != 0, let its = sys.spaces(window: found.number) {
            if let from = from ?? its.first, !isOwn(from) { h.cameFrom = from }
            if !its.contains(space) { staysHere(app) }
        }
        h.rect = rect
        hosts[id] = h
        if !byMargin { saveMarker() }
        if opening[id]?.picks == 0 { restack?() } // (nobody waits for it any more: it stood round a smaller app till the next look)
        if hidden { _ = await ax.setHidden(true, for: app) }
        let foundIn = ms(t0)
        hasWindow?(pid) // (marked before it had a window, an app isn't on every stage: again now)
        stays?()
        watch(pid)
        let placed = await place(h)
        await readButtons(h)
        await offStages(pid)
        guard hosts[id] === h else { return .failed(.ended, "quit while it was starting") }
        if !ran { leavesFull(h, within: 2) }
        count("opened")
        emit(.opened(id, ms: ms(t0)))
        note("\(id): open: process \(launchedIn) ms, window \(found.number) \(foundIn) ms, in place \(ms(t0)) ms (\(r(sys.bounds(window: h.window)))\(placed ? "" : ", its own size"))\(byMargin ? "" : ", the person's own"), type \(sys.policy(pid: pid).map { "\($0)" } ?? "?")")
        return .ready(h)
    }

    // The window an app is used through: Accessibility's main one, else what the hosting core's rules choose.
    // `front`: whether it may be made the front app for it (never over what the person went on to). `reopenAfter`: how long
    // one with no window is waited for before that's asked of it (one that ran already has none on its way).
    private func findWindow(_ pid: pid_t, ax: HostAX, opens id: HostID? = nil, starts: Bool = false, goes: Bool = false, byMargin: Bool, except gone: Set<Int> = [], for seconds: Double, reopens: Bool = true, reopenAfter: Double? = nil, front: () -> Bool) async -> HostWindow? {
        let t0 = sys.now()
        let except = gone.union(hosts.values.filter { $0.pid == pid }.map(\.window))
        var reopened = -10.0, fronted = false, near = false
        while sys.now() - t0 < seconds, sys.processRuns(pid: pid), !quitting {
            let been = sys.now() - t0
            let list = HostWindowChoice.candidates(sys.serverWindows(pid: pid) ?? [], pid: pid, excluded: { except.contains($0) || quickWindows.contains($0) },
                                                   orderedIn: { sys.orderedIn(window: $0) }, inSpace: { !(sys.spaces(window: $0) ?? []).isEmpty }, hidden: sys.isHidden(pid: pid))
            var none = list.isEmpty
            if !none, starts, !near { near = true; veilNears?() }
            if goes, !none, veiled == nil { keepsStill(); veil(pid) }
            if !none {
                let listed = await ax.windows(pid: pid) ?? []
                var main = await ax.mainWindow(pid: pid)
                if main == nil { main = await ax.focusedWindow(pid: pid) }
                let standard = listed.filter { !$0.minimized }.map(\.number)
                if let c = HostWindowChoice.choose(candidates: list, inSpace: { !(sys.spaces(window: $0) ?? []).isEmpty }, main: main, focused: nil, standard: standard, serverAllowed: been > options.serverAfter) {
                    var w = listed.first { $0.number == c.number }
                    if w == nil { w = await ax.window(pid: pid, number: c.number) }
                    if let w {
                        let from = sys.now()
                        while goes, sys.now() - from < 0.8, sys.processRuns(pid: pid), await ax.isFullScreen(pid: pid, window: w.number) != true { await sys.sleep(options.every) }
                        let full = await outOfFullScreen(pid, w.number, ax, asked: waited(id))
                        if full || goes, let bundle = id.flatMap({ $0.raw.hasPrefix("app:") ? String($0.raw.dropFirst(4)) : nil }) { wentFull?(bundle, full) }
                        return full ? await ax.window(pid: pid, number: w.number) ?? w : w
                    }
                }
                // (On screen before Accessibility lists it, up to ~2 s: asked again. All of them off it, and none listed: none
                // yet, an app that put its window away and keeps one it never showed, HostsMachine 2026-12-24.)
                none = standard.isEmpty && list.allSatisfy { !$0.onScreen && sys.orderedIn(window: $0.number) == false }
            }
            // (One just started may still be making what it hasn't shown: as long as the window server's word waits.)
            let patience = reopenAfter ?? (list.isEmpty ? options.reopenAfter : options.serverAfter)
            if none, reopens, been > patience, sys.now() - reopened > options.reopenWait {
                // Nothing yet: hidden, only minimized, or running with no window. As a Dock-icon click.
                if !fronted, front() { fronted = true; _ = await ax.frontmost(pid: pid) { true } }
                if let w = (await ax.windows(pid: pid) ?? []).first(where: \.minimized) { _ = await ax.restore(pid: pid, window: w.number) }
                if await ax.asking(pid: pid, window: 0) != true { _ = sys.reopen(pid: pid) }
                reopened = sys.now()
            }
            await sys.sleep(options.every)
        }
        return nil
    }

    // In a full screen of its own (Apple TV goes into one by itself as it starts; how a Margin of before left it; its own
    // button's): out of it, and on the Desktop again. Says whether it was in it.
    // macOS draws the way in and out of one, and the slide to it, over everything, whatever lies in front (27.3, 2026-12-25). But
    // one out of view leaves at once, behind what's shown: so Margin's Desktop is shown first, the slide there behind a held
    // screen, and the window leaves behind Margin's veil.
    // It can't leave while it asks something with a sheet: macOS says yes and nothing comes of it. `asked`: whether
    // what it's opened for is still waited for (nil: over with, its row closed): that question is then the person's to answer,
    // seen through the veil, for as long as they take.
    private func outOfFullScreen(_ pid: pid_t, _ window: Int, _ ax: HostAX, asked wants: (() -> Bool?)? = nil) async -> Bool {
        // (One at a time: the other one waits for the person's answer, say.)
        guard !goesOut.contains(pid), await ax.isFullScreen(pid: pid, window: window) == true, goesOut.insert(pid).inserted else { return false }
        let t0 = sys.now()
        count("taken out of full screen")
        defer { goesOut.remove(pid) }
        func shows() -> Bool { sys.serverWindows(pid: pid)?.first { $0.number == window }?.onScreen == true }
        if shows() || !desktopAway { veil(pid) }
        var tried = 0.0, last = t0, asked = -10.0, home: Double?
        var question: (rects: [CGRect], since: Double)?, seen: Double?, unseen: Double?, unpicked: Double?, back: Double?, fronted = false, keyed = false
        while tried < 6, sys.processRuns(pid: pid), !quitting, wants.map({ $0() != nil }) != false {
            if await ax.isFullScreen(pid: pid, window: window) != true { break }
            let its = wants == nil ? [] : await ax.questions(pid: pid) ?? [], now = sys.now(), there = shows()
            if there { (seen, unseen) = (seen ?? now, nil) } else { (seen, unseen) = (nil, unseen ?? now) }
            if its.isEmpty {
                question = nil
                tried += now - last
                if veiled == pid || there { veil(pid) }
                // (Its way in over before Margin's Desktop is asked for: 0.65 s. One that doesn't come leaves in view.)
                if let since = seen, now - (home ?? now) < 1.2 {
                    if home == nil, now - since > 0.65 {
                        if veiled == pid, still == nil { CATransaction.flush(); await sys.sleep(0.035); keepsStill() }
                        home = sys.now()
                        await keysHome()
                    }
                } else if now - asked > 0.3 { asked = now; _ = await ax.setFullScreen(pid: pid, window: window, false) }
            } else {
                if question == nil { count("asked something in its full screen"); note("window \(window) of pid \(pid): asks something in its full screen: the person's to answer") }
                if question?.rects != its { question = (its, now) }
                home = nil
                unpicked = wants?() == true ? nil : unpicked ?? now
                if let since = unpicked {
                    // (Another item picked meanwhile, not this one once more: Margin's Desktop for that one, the question there
                    // whenever this one is picked again.)
                    if now - since > 0.15, veiled == pid || fronted {
                        fronted = false
                        if veiled == pid { veil(pid); if desktopAway { await keysHome() }; unveil(anyway: true) }
                    }
                } else if !fronted {
                    if there || now - (unseen ?? now) > 0.2 {
                        (fronted, keyed) = (true, false)
                        keepsStill()
                        veil(pid)
                        if !there || !isFront(pid) { _ = await ax.frontmost(pid: pid) { true } }
                    }
                } else if let seen {
                    // (Where it stays, and once the slide there is over.)
                    let rests = now - seen > 0.6 && now - (question?.since ?? now) > 0.15
                    veil(pid, rests ? its : [])
                    // (Margin made itself the front app as it opened: Return is the question's.)
                    if rests, !keyed { keyed = true; if isFront(own) { _ = await ax.frontmost(pid: pid) { true } } }
                    if rests, still != nil { CATransaction.flush(); await sys.sleep(0.035); moves() }
                } else if veiled == pid {
                    // (The person went to another app, or another Desktop: at once.)
                    if inFront.map({ $0 != pid && $0 != own }) == true || now - (unseen ?? now) > 0.8 { (veiled, back) = (nil, nil); moves(); veilChanged?(.down) }
                } else if !desktopAway, isFront(own) {
                    // (Back in Margin, where this item is still the one picked: its question again.)
                    back = back ?? now
                    if let since = back, now - since > 0.3 { fronted = false }
                } else { back = nil }
            }
            last = now
            await sys.sleep(its.isEmpty ? 0.03 : 0.1)
        }
        // (Its attribute says so before its slide back is over: until its window keeps still on the Space shown.)
        let from = sys.now()
        var bounds = sys.bounds(window: window), rests = sys.now()
        while sys.now() - from < 3, sys.now() - rests < 0.25 || sys.orderedIn(window: window) != true {
            await sys.sleep(0.03)
            let b = sys.bounds(window: window)
            if b != bounds { bounds = b; rests = sys.now() }
            if home.map({ sys.now() - $0 > 0.6 }) != false, !desktopAway { moves() } // (the slide home over)
        }
        moves()
        note("window \(window) of pid \(pid): was in a full screen of its own: out of it in \(ms(t0)) ms")
        return true
    }
    private func waited(_ id: HostID?) -> (() -> Bool?)? {
        guard let id, let o = opening[id] else { return nil }
        return { o.closes ? nil : o.picks > 0 }
    }
    // Its window in a full screen of its own (not Margin's, when that's in one itself), by the window server.
    private func inOwnFull(_ h: Host) -> Bool {
        guard let its = sys.spaces(window: h.window)?.first, sys.spaceType(its) == ManagedSpace.fullScreenType else { return false }
        return sys.spaces(window: marginWindow)?.contains(its) != true
    }
    private func filmed(_ h: Host) -> Bool { h.inFull && inOwnFull(h) }
    // The other half of a split whose one is at its film: that one has the keys on Margin's Desktop.
    private var besideFilm: Host? {
        guard visible.count > 1, case let its = visible.keys.compactMap({ hosts[$0] }), its.contains(where: filmed) else { return nil }
        return its.filter { !filmed($0) }.max { visible[$0.id]?.z ?? 0 < visible[$1.id]?.z ?? 0 }
    }
    private func toBeside() async -> Bool {
        guard let other = besideFilm else { return false }
        return await serial { visible[other.id] != nil ? await bring(other) : false }
    }
    // (Said once macOS is done sliding to Margin's Desktop and the film still on, and taken back as that's left, or it's out.)
    private func saysFull(_ on: Bool) { fulls?(on ? Set(visible.keys.compactMap { hosts[$0] }.filter(filmed).map(\.window)) : []) }
    var atFilm: Bool { shown.flatMap { hosts[$0] }.map(filmed) == true } // what's shown is
    // One just started that goes into a full screen a moment after its window was found (`within`).
    // Later than that it's the person's doing, a film's own button: left in it (`inFull`; it was pulled out at once, a page's film
    // too, 2026-12-26) till it's out by itself, and in its place then. Margin's Desktop swiped to meanwhile: the film goes on,
    // its place empty, and its row goes back to it. (Taken out from there, macOS put its window on the Desktop before Margin's
    // and went to that.)
    private func leavesFull(_ h: Host, within seconds: Double? = nil) {
        guard h.leaves == nil else { return }
        h.leaves = Task {
            defer { h.leaves = nil }
            let t0 = sys.now()
            while let seconds, sys.spaces(window: h.window)?.first.flatMap({ sys.spaceType($0) }) != ManagedSpace.fullScreenType {
                guard sys.now() - t0 < seconds, hosts[h.id] === h, !quitting else { return }
                await sys.sleep(0.05)
            }
            // (macOS slides to it for 0.7 s, and shows Margin's Desktop a while before one that's left is out: that one says so already.)
            while seconds == nil, inOwnFull(h), sys.now() - t0 < 1.2 {
                guard !desktopAway else { h.inFull = true; return }
                await sys.sleep(0.05)
            }
            let itself = seconds == nil && !inOwnFull(h)
            guard hosts[h.id] === h, !quitting else { return }
            if !itself { guard await outOfFullScreen(h.pid, h.window, h.ax, asked: { [self] in
                guard hosts[h.id] === h else { return nil }
                return visible[h.id] != nil || held || (opening[h.id]?.picks ?? 0) > 0
            }) else { return unveil() } }
            if seconds != nil, case .app(let bundle) = h.target { wentFull?(bundle, true) }
            await serial {
                guard hosts[h.id] === h else { return }
                comesHere(h)
                await place(h)
                guard visible[h.id] != nil else { return }
                h.buttonsKnown = false // (its title bar is another one by now)
                await readButtons(h)
                expects?(visible.keys.compactMap { hosts[$0]?.window })
                if shown == h.id, !left(since: h.pid) { _ = await bring(h) }
                say(several: visible.count > 1)
                hostedWindow?(shownWindow)
            }
            unveil()
        }
    }
    // The screen held still while macOS slides (1.7 s at most, its freezer's own limit), whatever else lets go of its hold.
    private var still: Int?
    private func keepsStill() { if still == nil { still = hold() } }
    private func moves() { if let its = still { still = nil; letGo(its) } }
    // The apps that go into a full screen by themselves as they start (`wentFull` tells of each, and of one that didn't this
    // time; `FullAtStart`): the screen is held from their window on, and nothing of their way in is seen.
    var goesFull: ((String) -> Bool)?
    var wentFull: ((String, Bool) -> Void)?
    // Margin's own picture over the screen while an app leaves its full screen (OwnDesktop `veil`): macOS slides there and
    // back, and the app's window comes back loose over Margin, all of which the person saw. `through`: what they see and press
    // of the app meanwhile. Away once what was asked for is there (`unveil`).
    var veilChanged: ((HostVeil) -> Void)?
    var veilNears: (() -> Void)? // an app just started has its first window: it may go into a full screen now
    private var veiled: pid_t?, veiledAt = 0.0, goesOut: Set<pid_t> = []
    private func veil(_ pid: pid_t, _ through: [CGRect] = []) {
        if veiled == nil { veiledAt = sys.now(); count("veiled") }
        veiled = pid
        veilChanged?(.up(through: through))
    }
    // (Not while an app is on its way out of it still, nor before the item waited for is in.)
    private func unveil(anyway: Bool = false) {
        guard veiled != nil, anyway || goesOut.isEmpty && !switching else { return }
        veiled = nil
        Task {
            let t0 = sys.now()
            while desktopAway, veiled == nil, sys.now() - t0 < 1.5 { await sys.sleep(0.02) }
            if sys.now() - t0 > 0.01 { await sys.sleep(0.15) }
            if veiled == nil { moves(); veilChanged?(.down) }
        }
    }
    // Another item picked while an app asks something in its full screen: the slide back to Margin's Desktop is behind it all.
    private func closesVeil(besides ids: [HostID]) async {
        guard let pid = veiled, !goesOut.isEmpty, still == nil, let id = starting[pid], !ids.contains(id) else { return }
        veil(pid)
        CATransaction.flush()
        await sys.sleep(0.035)
        keepsStill()
    }

    // ---- where a window goes ----

    func aim(_ h: Host) -> CGRect {
        let page = reached(h)
        var f = page.insetBy(dx: -Self.crop, dy: -Self.crop)
        if h.isCopys {
            // (A preview's card has the page behind it round it, not Margin's ground: what reached past it was seen there.)
            let (side, low) = h.card ? (0, 0) : h.rounded ? (Self.side, Self.low(radius: pageRadius())) : (Self.line, Self.line)
            let above = min(h.card ? cardRoom(title(h)) : title(h), roomAbove(h, page) ?? .infinity)
            f = CGRect(x: page.minX - side - h.frame, y: page.minY - above, width: page.width + 2 * (side + h.frame), height: above + page.height + low + h.frame)
        }
        let top = screenTop(page)
        if f.minY < top, !lifts(h, page) { f = CGRect(x: f.minX, y: top, width: f.width, height: f.maxY - top) }
        return f.integral
    }
    // ---- a page's title bar out of its page (PageLift.swift, docs/WINDOWED-HOSTING.md) ----
    //
    // Whether its window goes higher than macOS lets one be put, behind the band over Margin or past the screen's edge. Only on
    // Margin's own Desktop, where that band is. Not with its browser's toolbar in for a moment, which is to be seen; a Safari's
    // that keeps its toolbar goes up with it (`keepsTops`). Not one Stage Manager hides, down again each time it's shown. Not
    // where another display lies above with one Desktop over both: it would be seen there. And not where it didn't work: its
    // title bar is covered then, as it is below that line (`titleInView`).
    private func lifts(_ h: Host, _ page: CGRect) -> Bool {
        guard options.lifts, h.isCopys, !h.card, h.resizable, !h.flat, flats[h.pid].map({ $0.misses < Self.flatAfter || sys.now() >= $0.till }) ?? true, h.top > 0, h.top <= (h.isSafari ? Self.safariTop : Self.liftedTop),
              ownDesktop?() ?? 0 != 0, !(hides && staged(h.pid)) else { return false }
        if h.isSafari { if let run = safari, run.lends, h.top > run.title { return false } } else if let usual = h.popupTop, usual > 0, h.top > usual { return false }
        guard sys.spansDisplays, case let all = sys.screens().map(\.all), let mine = all.first(where: { $0.intersects(page) }) else { return true }
        return !all.contains { $0.maxY <= mine.minY + 1 && $0.maxX > page.minX && $0.minX < page.maxX }
    }
    private static let liftedTop: CGFloat = 90 // a title bar, with a line for the address under it at most (Firefox's: 73)
    private static let safariTop: CGFloat = 160 // Safari's toolbar where it's not Margin's to hide, its row of tabs and its Favorites Bar under it
    private static let flatAfter = 3, flatFor = [1.0, 4, 15, 60, 300] // after the first miss, the second in a row …
    private var inDock: Set<pid_t> = [] // browsers whose title bars are covered for Stage Manager: said once
    private var flats: [pid_t: (misses: Int, till: Double)] = [:] // browsers whose windows didn't go up: that many in a row, and when they're tried again
    private var fell: [pid_t: Int] = [:], triedAgain: Set<pid_t> = [] // ...that came down by themselves over and over, so many times; and those `risesAgain` waits for
    private func isLifted(_ h: Host, _ frame: CGRect) -> Bool { frame.minY < screenTop(placement(of: h).page) - 0.5 }
    // The menu bar about to be seen, an app's own: the pages waiting behind that app are put down to the line, out of the bar's
    // strip, or macOS lays the wallpaper there (DesktopLook `plain`). Each goes up again as it's next shown (`place`).
    func clearsBar() {
        guard !quitting, !hidden else { return }
        for h in hosts.values where h.isCopys && visible[h.id] == nil && opening[h.id] == nil {
            let line = screenTop(placement(of: h).page)
            guard let b = sys.bounds(window: h.window), b.minY < line - 0.5, b.maxY > line else { continue }
            h.asked = nil
            Task { _ = await h.ax.setFrame(pid: h.pid, window: h.window, CGRect(x: b.minX, y: line, width: b.width, height: b.height), size: false) }
        }
    }
    // It's below the place it was put up to: its title bar is covered there, for now. Most often its browser was only busy, a new
    // tab of its opening (on a new Mac each page had an empty strip from then on, 2027-01-02). So it's tried again, later each
    // time it doesn't go, and where it never does that's seldom soon. One that `falls` over and over is left longer.
    private func staysFlat(_ h: Host, _ want: CGRect, _ why: String, falls: Bool = false) {
        h.flat = true
        if falls { fell[h.pid, default: 0] += 1 }
        let misses = (flats[h.pid]?.misses ?? 0) + 1
        let wait = falls ? min(60 * pow(5, Double(fell[h.pid]! - 1)), 3600) : Self.flatFor[min(misses, Self.flatFor.count) - 1]
        flats[h.pid] = (misses, max(flats[h.pid]?.till ?? 0, sys.now() + wait))
        count("a title bar covered instead")
        note("\(h.id): \(why), at \(r(sys.bounds(window: h.window))), asked \(r(want)): its title bar covered\(misses >= Self.flatAfter ? ", and so of all its browser's pages" : ""), tried again in \(Int(wait)) s")
        risesAgain(h.pid)
    }
    // (Not under the person's hand, as they type or into a switch. One that isn't shown by then goes up as it is.)
    private func risesAgain(_ pid: pid_t) {
        guard triedAgain.insert(pid).inserted else { return }
        Task {
            defer { triedAgain.remove(pid) }
            while !quitting, sys.processRuns(pid: pid), let till = flats[pid]?.till {
                let left = till - sys.now()
                if left > 0 { await sys.sleep(left); continue }
                let all = hosts.values.filter { $0.pid == pid }, its = all.filter { visible[$0.id] != nil && $0.phase == .shown }
                if !its.isEmpty, !hidden, !desktopAway, sys.buttonsDown || sys.typing || busy || following { await sys.sleep(0.25); continue }
                for h in all { h.flat = false }
                guard !its.isEmpty, !hidden, !desktopAway else { return }
                await serial {
                    for h in its where visible[h.id] != nil && h.phase == .shown { await place(h) }
                }
                for h in its { boundsChanged?(h.window) }
                if flats[pid]?.till == till { return } // (none of them goes up where it is now)
            }
        }
    }
    // One up there about to be brought forward, or just so (HostAX `forward`): its app has it down at the line for a moment,
    // and the screen is held still for that long.
    private var rising: [Int: (times: Int, hold: Int?)] = [:]
    private func rises(_ window: Int, _ begins: Bool) {
        if begins {
            if rising[window] == nil { rising[window] = (0, desktopAway || hidden ? nil : hold()) }
            rising[window]!.times += 1
        } else if let its = rising[window] {
            guard its.times < 2 else { rising[window]!.times -= 1; return }
            rising[window] = nil
            boundsChanged?(window)
            if let token = its.hold { letGo(token) }
        }
    }
    // While the sidebar's edge is dragged the page area is where Margin's page has it before that's on the screen, a few
    // frames: the sidebar made wider, the window had left its place first, and the bare ground stood between them
    // (2026-12-23). So on the page area's own sides it reaches as far as it did in the last frames too: under the sidebar.
    // Beside another pane it's where its pane was then, both of them at the same moment: Margin's page lies between them,
    // and covers a pane made smaller at once.
    private var lately: [HostID: [(until: Double, pane: CGRect)]] = [:]
    // How long that is (s): less than a frame. (0.1 while a step took Margin itself 20 ms, one window's told to the next: the
    // windows were up to 52 pt behind a divider, with 0.012 at most 10 and 2 frames of 108; filmed, 2026-12-24.)
    static let onScreen = 0.012
    private func reached(_ h: Host) -> CGRect {
        let page = placement(of: h).page, t = sys.now()
        return Self.reached(h.rect ?? page, of: page, lately: (lately[h.id] ?? []).filter { t - $0.until < Self.onScreen }.map(\.pane))
    }
    // (`lately`: where the pane was in the last frames, the oldest first.)
    nonisolated static func reached(_ pane: CGRect, of page: CGRect, lately: [CGRect]) -> CGRect {
        guard let then = lately.first else { return pane }
        let left = abs(pane.minX - page.minX) < 0.5 ? lately.reduce(pane.minX) { min($0, $1.minX) } : then.minX
        let right = abs(pane.maxX - page.maxX) < 0.5 ? lately.reduce(pane.maxX) { max($0, $1.maxX) } : then.maxX
        return right - left > 40 ? CGRect(x: left, y: pane.minY, width: right - left, height: pane.height) : pane
    }
    // What of a page's window is above its page: its title bar, and the line Safari draws under that, over the page's first
    // half point.
    private func title(_ h: Host) -> CGFloat { h.top > 0 ? h.top + 1 : 0 }
    // A page under another pane, its browser's toolbar there for a moment: no higher than its title bar reaches, or the toolbar
    // stood over the pane above it. (Its page starts lower for that, as one at the top of the screen does.)
    private func roomAbove(_ h: Host, _ page: CGRect) -> CGFloat? {
        guard let usual = h.isSafari ? safari?.title : h.popupTop, usual > 0, h.top > usual,
              visible.contains(where: { id, v in id != h.id && v.rect.map { $0.maxY <= page.minY + 1 && $0.minX < page.maxX - 1 && $0.maxX > page.minX + 1 } == true }) else { return nil }
        return usual + 1
    }
    // How much of a page's window is its title bar: in view over the page with Margin's toolbar off, where its window isn't put
    // higher, out of sight (`lifts`). Where it is now is the window controller's to look at (`titleShown`). Nil: it has none.
    func titleInView(_ number: Int) -> CGFloat? {
        guard let h = hosts.values.first(where: { $0.window == number }), h.isPage, h.top > 0, rising[number] == nil else { return nil }
        return title(h)
    }
    // The page in a window whose browser draws a frame round it, its corners round (Edge's, with its toolbar; Chrome's beside an
    // extension's side panel): the frame's width.
    func pageFramed(_ number: Int) -> CGFloat? {
        guard let h = hosts.values.first(where: { $0.window == number }), h.frame > 0 else { return nil }
        return h.frame
    }
    // (macOS keeps a window's top below the menu bar's band. On its very line it may stand; asked for a point higher, it's put one
    // below it, and that point of Margin's ground was a light line over a page alone in the window.)
    private func screenTop(_ page: CGRect) -> CGFloat {
        let all = sys.screens()
        guard let s = all.first(where: { $0.all.intersects(page) }) ?? all.first else { return 0 }
        return s.all.minY + max(s.bar, 24)
    }
    func near(_ a: CGRect?, _ b: CGRect, _ by: CGFloat = 1) -> Bool {
        guard let a else { return false }
        return abs(a.minX - b.minX) <= by && abs(a.minY - b.minY) <= by && abs(a.maxX - b.maxX) <= by && abs(a.maxY - b.maxY) <= by
    }
    func r(_ c: CGRect?) -> String { c.map { "\(Int($0.minX)),\(Int($0.minY)) \(Int($0.width))×\(Int($0.height))" } ?? "gone" }

    private var deaf: [Int: Double] = [:] // windows whose app didn't answer as they were placed, and when

    // Set over its page, checked by the window server's own read. True: it fills it, or is centred in it at its own size.
    // (`exactly`: one that was pulled at, back to the very point.)
    @discardableResult func place(_ h: Host, keepsSize: Bool = false, exactly: Bool = false) async -> Bool {
        // (While the Dock still keeps its strip, macOS cuts every window to the height above it.)
        let t0 = sys.now()
        while clear?() == false, sys.now() - t0 < 0.7 { await sys.sleep(0.008) }
        if h.inFull || visible[h.id] != nil && opening[h.id] == nil, h.leaves == nil {
            let full = inOwnFull(h)
            if h.inFull, full { return true }
            if h.inFull { h.inFull = false; saysFull(true) }
            if full { leavesFull(h); return false }
        }
        if h.isCopys, !h.cornersRead, let r = sys.corners(window: h.window) { (h.cornersRead, h.rounded) = (true, r.contains { $0 > 0 }) }
        let want = aim(h), last = h.kept
        guard want.width > 40, want.height > 40 else { return false }
        defer { if h.isCopys, h.asked == want { short(h, want) } }
        let up = isLifted(h, want)
        if h.isCopys, !h.card, !up, options.lifts, hides, staged(h.pid), inDock.insert(h.pid).inserted { note("\(h.id): its browser has a Dock icon, with Stage Manager on: its pages' title bars covered") }
        if near(sys.bounds(window: h.window), want, exactly ? 0.4 : 1) { (h.asked, h.small, h.kept, h.refused) = (want, false, nil, 0); learnFloor(h, want.size, want); return true }
        // (It ended short of this very place before, and is there still. Asked again each time, a switch to it took 0.1 s
        // more, and one a few points short of its page, a terminal's, went to the page's corner and back.)
        if let k = last, k.want == want, sys.now() - k.at < 300, near(sys.bounds(window: h.window), k.got, exactly ? 0.4 : 1) {
            h.asked = want
            return true
        }
        h.kept = nil
        h.asked = want
        if h.before?.want != want { h.before = (want, sys.bounds(window: h.window)?.size) }
        h.quiet = sys.now() + 1.5
        defer { h.quiet = sys.now() + 0.12 }
        // (Smaller than its page the last time: in the middle at once, and asked there whether it takes the page's size now.
        // Asked from the page's corner it stood in that for 0.1 s at each placing.)
        var whole = h.resizable && !keepsSize
        // (One that filled its page one way has a shape of its own: the largest of that shape there is here. Asked for the
        // whole page from the middle, macOS cut it at the display's edge, and it grew at each of the next switches.)
        if whole, h.small, let k = last, abs(k.got.width - k.want.width) <= 2 || abs(k.got.height - k.want.height) <= 2,
           let its = sys.bounds(window: h.window)?.size, its.width > 0, its.height > 0 {
            let by = min(want.width / its.width, want.height / its.height), most = CGSize(width: (its.width * by).rounded(.down), height: (its.height * by).rounded(.down))
            let all = CGRect(origin: lies(h, most, want), size: most)
            _ = await put(h, all, size: true)
            whole = await !settled(h, all)
        }
        if whole, h.small, let its = sys.bounds(window: h.window)?.size, isSmall(its, want) {
            let at = lies(h, its, want)
            if !near(sys.bounds(window: h.window), CGRect(origin: at, size: its)) { _ = await put(h, CGRect(origin: at, size: its), size: false) }
            let all = CGRect(origin: at, size: want.size)
            _ = await put(h, all, size: true)
            // (Larger than it was, cut at the display's edge from there: from the corner then, not a step more at each switch.)
            whole = await settled(h, all) || sys.bounds(window: h.window).map { !isSmall($0.size, want) || $0.width > its.width + 1 || $0.height > its.height + 1 } ?? true
        }
        if whole {
            // (Its app doesn't answer: one wait is enough to know, not a second one for its frame.)
            let first = sys.now(), full = await h.ax.isFullScreen(pid: h.pid, window: h.window)
            if full == nil, sys.now() - first > 0.8 * Double(HostAX.answers) { deaf[h.window] = sys.now(); return false }
            if full == true {
                // (One that's shown, or was just started: by itself, however long its question takes, not with all else waiting for it.)
                if h.leaves != nil || visible[h.id] != nil { leavesFull(h); return false }
                if await outOfFullScreen(h.pid, h.window, h.ax, asked: starting[h.pid] == h.id ? waited(h.id) : nil) { h.asked = want; comesHere(h) }
            }
            defer { if full == true { unveil() } }
            // (Known to go no smaller: there with that size, asked for less all the same: it may by now.)
            var took = false
            let its = size(h, want), goal = goal(h, want), cut = CGRect(origin: goal.origin, size: its)
            for attempt in 0..<2 {
                let asked = sys.now(), e = await put(h, goal, size: true)
                took = e == .success
                // (Its app doesn't answer: nothing more is waited for here, and it's asked again once it may, `poll`.)
                if e == .cannotComplete, sys.now() - asked > 0.8 * Double(HostAX.answers) {
                    note("\(h.id): doesn't answer: left at \(r(sys.bounds(window: h.window))), asked \(r(want)) again later")
                    deaf[h.window] = sys.now()
                    return false
                }
                guard sys.bounds(window: h.window) != nil else { return false } // (it quit meanwhile, or closed it)
                if e == .invalidUIElement || e == .cannotComplete { _ = await h.ax.refresh(pid: h.pid, window: h.window) }
                if await settled(h, want, or: cut) {
                    (h.small, h.refused) = (false, 0)
                    if up { flats[h.pid] = nil }
                    guard h.asked == want else { return false }
                    guard its != want.size, let b = sys.bounds(window: h.window), !fits(b.size, want) else { learnFloor(h, want.size, want); return true }
                    h.kept = (want, b, sys.now())
                    learnFloor(h, b.size, want)
                    learnLater(h, b.size, want) // (an app slow to answer)
                    return true
                }
                // (Down at the screen's line still, asked several times over by then: PageLift. Or again: its browser brought it forward
                // for a tab of its a moment after, and macOS has it at the line with that. So it's put up once more first.)
                if up, took, h.asked == want, let b = sys.bounds(window: h.window), b.minY > want.minY + 1 {
                    if attempt == 0 { note("\(h.id): down at the screen's line as it was put past it: once more"); continue }
                    staysFlat(h, want, "not taken past the screen's line")
                    return await place(h, keepsSize: keepsSize, exactly: exactly)
                }
                if attempt == 0, took { break }
                await sys.sleep(0.1)
            }
            // (Refused, that's no size of its own: it was learnt as the smallest the app takes, for good. Asked again later, `poll`.)
            h.refused = took ? 0 : h.refused + 1
            if !took, h.refused < 4, h.asked == want {
                note("\(h.id): refused its place \(r(want)): asked again later")
                deaf[h.window] = sys.now()
                return false
            }
        }
        // It keeps a size of its own: in the middle of its page, or from the page's corner when it's the larger.
        guard let got = sys.bounds(window: h.window), h.asked == want else { return false }
        if h.resizable, !keepsSize { h.small = !h.isCopys && isSmall(got.size, want) }
        if !keepsSize {
            // (One of a fixed size: known at once.)
            if !h.resizable || fits(got.size, want) || h.before?.size != got.size { learnFloor(h, got.size, want) } else { learnLater(h, got.size, want) }
        }
        // (A page always from the top: its title bar is under Margin's toolbar there, in view anywhere else.)
        let to = CGRect(origin: lies(h, got.size, want), size: got.size)
        // (To the point, not nearly: as a theme comes in its page eases to its place in steps of less than one, and the last left it beside its middle.)
        if !near(got, to, 0.4) {
            _ = await put(h, to, size: false)
            _ = await settled(h, to)
        }
        if !h.isCopys || !fits(got.size, want), !keepsSize, h.asked == want, let b = sys.bounds(window: h.window), near(b, to) { h.kept = (want, b, sys.now()) }
        return true
    }
    // The smallest its app takes, by what it kept when asked for less; one that takes less by now has none known there.
    private func learnFloor(_ h: Host, _ got: CGSize, _ want: CGRect) {
        let page = (h.rect ?? placement.page).size, was = h.floor ?? .zero // (what the window has beyond its page, as `aim` has it)
        func least(_ got: CGFloat, _ want: CGFloat, _ page: CGFloat, _ was: CGFloat) -> CGFloat { got > want + 1 ? got - (want - page) : was <= page + 1 ? was : 0 }
        let floor = CGSize(width: least(got.width, want.width, page.width, was.width), height: least(got.height, want.height, page.height, was.height))
        h.least = CGSize(width: floor.width > 0 ? floor.width + want.width - page.width : 0, height: floor.height > 0 ? floor.height + want.height - page.height : 0)
        guard floor != was else { return }
        h.floor = floor == .zero ? nil : floor
        onAppMinimums?()
    }
    // A window still as large as before it was asked says nothing yet: many an app answers first and lays itself out after
    // (HostsMachine's 40 ms on, over 100 beside another app's start: its whole page was learnt as the smallest it takes, no
    // split had room for that, and its window lay over the other half, 2026-12-24). So it's known once it has held a while.
    private func learnLater(_ h: Host, _ got: CGSize, _ want: CGRect) {
        h.later?.cancel()
        h.later = Task {
            let t0 = sys.now()
            while sys.now() - t0 < options.windowPlaceWait, sys.bounds(window: h.window)?.size == got { await sys.sleep(0.03) }
            guard !Task.isCancelled, hosts[h.id] === h, h.asked == want, !following, !quitting, let now = sys.bounds(window: h.window)?.size else { return }
            if now == got { return learnFloor(h, got, want) }
            await serial { if h.asked == want { await place(h) } }
            if visible[h.id] != nil, visible.count > 1 { hostedWindows?(shownList()) }
        }
    }
    private func fits(_ s: CGSize, _ want: CGRect) -> Bool { s.width <= want.width + 1 && s.height <= want.height + 1 }
    // Where a window of that size lies in its place. Smaller: in the middle of it (a page's: at its corner, its title bar under
    // Margin's toolbar there, in view anywhere else). Larger, its app going no smaller (docs/PEEK-SPLIT.md §4b): from its corner
    // too, the rest of it out of sight past the page's end and the display's, or under the panes beside and below it (`pairs`).
    private func lies(_ h: Host, _ s: CGSize, _ want: CGRect) -> CGPoint {
        inside(CGPoint(x: h.isCopys || s.width > want.width ? want.minX : (want.midX - s.width / 2).rounded(),
                       y: h.isCopys || s.height > want.height ? want.minY : (want.midY - s.height / 2).rounded()), s, want)
    }
    // Another display to the right of Margin's, or below it: a window that has more than half of itself past the edge is that
    // one's to macOS, and jumps over to it (measured on 27.3, 2026-12-25; with one Desktop over all displays what's past the
    // edge is simply seen there). So its pane keeps room for that much of it (`floor(of:)`), and where there's none for all of
    // them the window goes further left, or up, under the pane beside it.
    private var beyond: (right: Bool, below: Bool) = (false, false)
    func displaysChanged() {
        let was = beyond, mine = placement.display
        let all = mine.isEmpty ? [] : sys.screens().map(\.all)
        beyond = (all.contains { $0.minX >= mine.maxX - 1 && $0.minY < mine.maxY && $0.maxY > mine.minY }, all.contains { $0.minY >= mine.maxY - 1 && $0.minX < mine.maxX && $0.maxX > mine.minX })
        guard beyond != was, !hosts.isEmpty else { return }
        for h in hosts.values { h.kept = nil }
        onAppMinimums?()
        guard visible.count > 1, !following, !quitting else { return }
        Task { _ = await serial { await placeAll(visible.keys.compactMap { hosts[$0] }) }; hostedWindows?(shownList()); look() }
    }
    // Margin on another display, or its own at another size: what a window did on the one before says nothing of this one. And one
    // asked while macOS still had it on the other didn't take its new size, and stood in the middle at its old one until the
    // third switch to it (its Desktop moved over in Mission Control, 2026-12-25): looked at again once all is over there.
    private var overThere: Task<Void, Never>?
    private func onDisplay(from: CGRect) {
        displaysChanged()
        guard !from.isEmpty else { return }
        for h in hosts.values { (h.kept, h.small) = (nil, false) }
        settlesThere(0.5)
    }
    // (Its Desktop not in view by then: from when it is, `look`. Opened ten seconds after it was moved, an app kept its old width.)
    private var unsettled = false
    private func settlesThere(_ first: Double) {
        unsettled = false
        overThere?.cancel()
        overThere = Task {
            for wait in [first, 1, 2] {
                await sys.sleep(wait)
                guard !Task.isCancelled, !quitting else { return }
                guard sys.onScreenWindows()?.contains(where: { $0.number == marginWindow }) != false else { unsettled = true; return }
                guard !following, !switching, !hidden else { continue }
                let off = visible.keys.compactMap { hosts[$0] }.filter { h in h.resizable && !near(sys.bounds(window: h.window), aim(h)) }
                guard !off.isEmpty else { continue }
                for h in off { (h.kept, h.small) = (nil, false) }
                _ = await serial { await placeAll(off.filter { visible[$0.id] != nil }) }
                hostedWindows?(shownList())
                look()
            }
        }
    }
    // How much of a window has to stay on Margin's. On any but the display with the menu bar macOS leaves a window where it was that
    // would have a fifth of its width, or height, or more over the edge (27.3).
    private var part: CGFloat { sys.spansDisplays ? 1 : placement.display.origin == .zero ? 0.5 : 0.8 }
    private func inside(_ at: CGPoint, _ s: CGSize, _ want: CGRect) -> CGPoint {
        guard beyond.right || beyond.below else { return at }
        let d = placement.display
        return CGPoint(x: beyond.right && s.width > want.width + 1 ? min(at.x, (d.maxX - s.width * part).rounded(.down) - 4) : at.x,
                       y: beyond.below && s.height > want.height + 1 ? min(at.y, (d.maxY - s.height * part).rounded(.down) - 4) : at.y)
    }
    // What its app is asked for: its place, from where a window that goes no smaller has to lie.
    private func goal(_ h: Host, _ want: CGRect) -> CGRect { CGRect(origin: inside(want.origin, size(h, want), want), size: want.size) }
    // The size its window has there, by what's known of it.
    private func size(_ h: Host, _ want: CGRect) -> CGSize {
        if let k = h.kept, k.want == want { return k.got.size }
        return CGSize(width: max(want.width, h.least.width), height: max(want.height, h.least.height))
    }
    // (Not one that's sized in steps, a terminal's by its characters: that one is a few points short, and fills its page.)
    private func isSmall(_ s: CGSize, _ want: CGRect) -> Bool { s.width < want.width - 40 || s.height < want.height - 40 }
    // It keeps a size of its own: a drag of the page area doesn't take it along.
    func keepsSize(_ number: Int) -> Bool { hosts.values.first { $0.window == number }.map { !$0.resizable || $0.small } ?? false }
    // Its app asked to put its window there. One that's in view: its buttons covered at both places before (MarginWindowController `windowGoes`).
    private func put(_ h: Host, _ frame: CGRect, size: Bool, live: Bool = false) async -> AXError {
        let seen = visible[h.id] != nil, number = h.window
        if seen { if !live || !following { moving?(number, frame) }; minds(h, for: 1) }
        defer { if seen { h.mindedUntil = sys.now() + 0.3 } }
        // (There as soon as its place is asked for: its app's new layout can take a few frames more.)
        let there: @Sendable () -> Void = { [weak self] in Task { @MainActor [weak self] in if seen { self?.moved?(number) } } }
        let from = live ? sys.bounds(window: number) : nil, lift = isLifted(h, frame) ? PageLift(pid: h.pid, window: number) : nil
        if lift != nil, h.ax.rises == nil { h.ax.rises = { [weak self] n, begins in self?.rises(n, begins) } }
        let e = await h.ax.setFrame(pid: h.pid, window: number, frame, size: size, live: live, from: from, lift: lift, placed: there)
        if seen { moved?(number) }
        return e
    }
    // A shown window's bounds read off the main thread for a while, whatever may move it (Margin's own asks, its app, a press in
    // it), and drawn round at each change: an app says it moved up to 0.1 s after its first step, and one that lands late, or by
    // steps, had been looked at by then.
    private func minds(_ h: Host, for seconds: Double) {
        h.mindedUntil = max(h.mindedUntil, sys.now() + seconds)
        guard !h.minded else { return }
        h.minded = true
        Task {
            defer { h.minded = false }
            var seen = sys.bounds(window: h.window)
            while hosts[h.id] === h, visible[h.id] != nil, !quitting, !hidden, case let left = h.mindedUntil - sys.now(), left > 0 {
                guard let now = await sys.changed(window: h.window, from: seen, within: min(left, 0.2)) else {
                    if sys.bounds(window: h.window) == nil { return } // (gone: said at once, over and over)
                    continue
                }
                seen = now
                boundsChanged?(h.window)
            }
        }
    }
    // A page's window has no size of its own: lower than asked, it was cut, and is asked again (`poll`).
    private func short(_ h: Host, _ want: CGRect) {
        let low = sys.bounds(window: h.window).map { $0.height < want.height - 1 } ?? false
        if low { note("\(h.id): its window cut to \(r(sys.bounds(window: h.window))), asked \(r(want))"); count("a window cut") }
        (h.cut, h.cutAt) = low ? (h.cut + 1, sys.now()) : (0, 0)
    }
    private func settled(_ h: Host, _ want: CGRect, or other: CGRect? = nil) async -> Bool {
        let t0 = sys.now()
        var last = sys.bounds(window: h.window), still = t0
        while true {
            let b = sys.bounds(window: h.window)
            if near(b, want, options.tolerance) || other.map({ near(b, $0, options.tolerance) }) == true { return true }
            if b != last { last = b; still = sys.now() }
            if sys.now() - still > options.placeSettle || sys.now() - t0 > options.windowPlaceWait { return false }
            await sys.sleep(0.004)
        }
    }
    // Where its window lies when that's not where it was put.
    private func isOff(_ h: Host) -> CGRect? {
        guard let b = sys.bounds(window: h.window), let a = h.asked, !near(b, a), h.kept.map({ !near(b, $0.got) }) ?? true else { return nil }
        return b
    }
    // Out of hiding macOS has each window whole on its display, so one that's larger than its pane there, past the display's end,
    // stood over the panes before it (2026-12-24). Its app may move it a moment after it said it's out.
    private func rights(_ list: [Host]) async {
        guard case let off = list.filter({ isOff($0) != nil }), !off.isEmpty else { return }
        count("back past the display's end")
        placedAll = await placeAll(off) && placedAll
    }
    private func placeAll(_ list: [Host]) async -> Bool {
        let tasks = list.map { h in Task { await place(h) } }
        var all = true
        for t in tasks { all = await t.value && all }
        return all
    }

    // ---- in front ----

    // The raises still on their way once a window is in front, called off: one landed after its popup's own, and put the
    // page over it (2026-12-23).
    // (`over`: given up. Not asked to be the front app after that either: it came over what was shown by then, once it answered.)
    private nonisolated final class LastAsk: @unchecked Sendable { nonisolated(unsafe) var off = false, over = false }

    // The front one of what Margin holds and Margin's own base, by the window server.
    private func order() -> [Int] {
        let mine = Set(hosts.values.map(\.window)).union([marginWindow])
        return sys.order().filter(mine.contains)
    }
    // (The window server's own word, where it can be read: the workspace's comes a few ms later.)
    func isFront(_ pid: pid_t) -> Bool { (sys.frontProcess() ?? sys.frontApp()) == pid }
    // That window alone in front of everything, with the keys. In one step where it can be: its app the front one by the
    // window server, then the window raised, there 14 to 30 ms later, and made its app's key one. AppKit's activation, which
    // Accessibility asks for, brings every window of the app right under the active one's first and over it 25 ms later: 2
    // frames of a page beside half a split, 2026-12-23. False: not there, Accessibility's way then.
    func fronts(_ pid: pid_t, _ window: Int, _ ax: HostAX, then: (@Sendable () -> Void)? = nil) -> Bool {
        if isUnder(window), keysOnly(pid, window) { then?(); return true }
        guard sys.becomesFront(pid: pid, window: window) else { return false }
        Task { await raise(pid, window, ax, then: then) }
        return true
    }
    // Raised, and the keys with it, unless another window was to have them meanwhile. (`then`: as its app has answered.)
    func raise(_ pid: pid_t, _ window: Int, _ ax: HostAX, then: (@Sendable () -> Void)? = nil) async {
        guard !hidden else { return }
        keysTo = window
        if isUnder(window), keysOnly(pid, window) { then?(); return }
        _ = await ax.raise(pid: pid, window: window, allowed: { true }, then: then)
        if keysTo == window, sys.frontsAtOnce, isFront(pid) { sys.takesKeys(pid: pid, window: window) }
    }
    private var keysTo = 0
    // An app in front whose keys are with none of its windows in view: the front one of them has them. (macOS gives them to
    // no other window when an app with no Dock icon closes the one that had them, a dialog or a page's popup: it took no
    // key more until a click, 2026-12-23. `gone`: one just closed, still listed for a moment.)
    private func rekey(_ pid: pid_t, gone: Int? = nil) async {
        // (Not as what's pressed in its browser's toolbar opens: the page's last window went just then, and the panel shut again as the
        // keys came back to the page, one press in three in a split, 2026-12-26.)
        func its() -> Host? { isFront(pid) && !quitting && !hidden && lent?.opens != true ? hosts.values.first { $0.pid == pid && visible[$0.id] != nil } : nil }
        guard let ax = its()?.ax else { return }
        let has = await ax.focusedWindow(pid: pid)
        guard !held, its() != nil, let list = sys.onScreenWindows()?.prefix(while: { $0.number != marginWindow }).filter({ $0.pid == pid && $0.isWindow && $0.number != gone }),
              let first = list.first, !list.contains(where: { $0.number == has }) else { return }
        count("keys given back")
        await raise(pid, first.number, ax)
    }
    // A page's window with its browser's toolbar just closed for its popup: macOS gives the keys to the ordinary window the
    // browser has behind the page, a few ms after the page's had them, and what was typed next went into that one's address
    // bar (2026-12-28). Looked at until that's past. (`rekey` leaves it: that window can lie between the page and Margin's base.)
    func keysBack(_ h: Host) {
        Task {
            for wait in [0.04, 0.08, 0.15, 0.25] {
                await sys.sleep(wait)
                @MainActor func still() -> Bool { hosts[h.id] === h && shown == h.id && lent == nil && !held && !hidden && !quitting && isFront(h.pid) }
                guard still() else { return }
                let has = await h.ax.focusedWindow(pid: h.pid)
                guard still(), has != h.window, let its = sys.onScreenWindows()?.filter({ $0.pid == h.pid }).map(\.number), its.contains(h.window),
                      !its.prefix(while: { $0 != h.window }).contains(where: { $0 == has }) else { continue } // (one of its own in front of it)
                count("keys given back")
                fronted[h.pid] = sys.now() // (a field of Margin's in use by now keeps them: `bringsFront`)
                await raise(h.pid, h.window, h.ax)
            }
        }
    }
    // One of a shown app's other windows gone from view: closed, the keys to another of its windows (`rekey`). There still,
    // its yellow button put it in Stage Manager's strip or the Dock, and macOS may make some other app the front one for it:
    // what's shown again.
    private func ownGone(_ lost: Set<Int>) async {
        let t0 = sys.now()
        if let f = sys.frontApp(), visible.keys.contains(where: { hosts[$0]?.pid == f }) { await rekey(f) }
        while !quitting, sys.now() - t0 < 0.5, lost.contains(where: { sys.bounds(window: $0) != nil }) {
            if let f = sys.frontApp(), f != own, !pids.contains(f) {
                // (Not one its app takes away itself while another is in front, as panels do: Margin came back at each ⌘Tab.)
                guard minimized(lost, within: 1.5) else { return }
                guard let id = shown, let h = hosts[id] else { return }
                count("in front again after a window minimized")
                note("window \(lost) of its own gone from view, not closed, and another app (pid \(f)) in front: what's shown in front again")
                _ = await serial { visible[id] != nil ? await bring(h) : true }
                return
            }
            await sys.sleep(0.02)
        }
    }
    // Whether one of these was pressed at its yellow button just now.
    private func minimized(_ its: Set<Int>, within seconds: Double) -> Bool {
        guard let p = sys.clicked(within: seconds) else { return false }
        return its.contains { sys.bounds(window: $0).map { CGRect(x: $0.minX, y: $0.minY, width: 90, height: 40).contains(p) } ?? false }
    }
    // (`wanted`: no longer waited for once it says no. An app that hangs held the next pick for all of `frontWait`.)
    private func bring(_ h: Host, within: Double? = nil, goes: Bool = false, wanted: (@MainActor () -> Bool)? = nil) async -> Bool {
        let pid = h.pid, window = h.window, ax = h.ax, t0 = sys.now()
        // (Margin hidden: its own activation, as the app shown went first, asked for that one back, and it stood on the
        // Desktop by itself with the keys, 2026-12-23.)
        guard !hidden else { return true }
        if !goes, filmed(h) { return true }
        if visible[h.id] != nil, case let its = visible.keys.compactMap({ hosts[$0] }).filter({ $0 === h || !filmed($0) }), case let pairs = pairs(its), !pairs.isEmpty { return await pile(its, pairs, focused: h, wanted: wanted) }
        if order().first == window, isFront(pid), !covered([window]), !filmed(h) || desktopAway {
            Task { await sys.sleep(0.03); await rekey(pid) }
            return true
        }
        fronted[pid] = t0
        // (Another of a browser's windows, one of the person's too, was its main one: in front with it for a moment, unless
        // this one is.)
        let main = h.isPage, last = LastAsk()
        func ask() { Task { if main, !last.over { await ax.makeMain(pid: pid, window: window) }; _ = await ax.frontmost(pid: pid) { !last.over }; _ = await ax.raise(pid: pid, window: window) { !last.off } } }
        // (A dialog of its own there: every window it has at once, or it stood without it for a frame or two.)
        let step = !h.isPage && h.over.contains { sys.orderedIn(window: $0) == true } && sys.allFront(pid: pid) || fronts(pid, window, ax)
        if !step { ask() }
        var asked = step ? t0 - 0.34 : t0, anew = false
        while sys.now() - t0 < (within ?? options.frontWait), sys.processRuns(pid: pid) {
            if hidden { last.off = true; return true }
            // (The person went to another Desktop meanwhile, and none of Margin's is on the screen: nothing more is asked, or
            // they'd be back here, or the app they went to without its keys. It's in front here as they come back.)
            if desktopAway { (last.off, last.over) = (true, true); return true }
            if sys.now() - t0 > 0.1, order().first != window, wanted?() == false { break }
            if sys.now() - t0 > 0.4 { letGo() } // (the screen, a small app's switch, `present`: not held any longer for it)
            // (Another app's window that stays over it whatever is asked: not waited for long.)
            if order().first == window, sys.now() - t0 > 0.3 || !covered([window]) { last.off = true; return true }
            if sys.now() - asked > 0.4 {
                if !anew, sys.now() - t0 > 0.7 { anew = true; await offStage(h) }
                asked = sys.now()
                count("asked to the front again")
                ask()
            }
            await sys.sleep(0.004)
        }
        (last.off, last.over) = (true, true)
        return false
    }

    // On Margin's Desktop by the window server's word and still not on the screen, its app in front and not hidden: Stage Manager
    // has it on no stage there, where Margin went from an app's full screen to a Desktop of its own with the window shown already
    // (2026-12-24), and asking for the front changed nothing. Hidden and shown once, it's there.
    private func offStage(_ h: Host) async {
        guard let space = ownDesktop?(), space != 0, !desktopAway, !hidden, isFront(h.pid), !order().contains(h.window),
              sys.spaces(window: h.window)?.contains(space) == true, sys.isHidden(pid: h.pid) == false else { return }
        count("hidden and shown to be on the stage")
        note("\(h.id): on this Desktop, not on the screen: hidden and shown")
        hidAt = sys.now()
        _ = await h.ax.setHidden(true, for: h.app)
        _ = await h.ax.setHidden(false, for: h.app)
    }

    // A split's: the focused one's app in front, then the others' windows raised only: macOS puts those of an app that isn't
    // the active one right under the active one's (asked before it, they went under the app shown before). One activation,
    // 16 to 25 ms for both; each brought in front in turn took 60 to 96 and was the active app for a moment (2026-12-23).
    // (`absent`: the ones that didn't come, their apps not answering.)
    private var absent: Set<HostID> = []
    private func bring(_ items: [Item], focused: HostID, wanted: (@MainActor () -> Bool)? = nil) async -> Bool {
        absent = []
        // (One of them at its film: that alone when it's the one picked, else the others.)
        if let film = items.first(where: { filmed($0.host) }), items.count > 1 {
            return await bring(film.host.id == focused ? [film] : items.filter { !filmed($0.host) }, focused: focused, wanted: wanted)
        }
        if case let its = items.map(\.host), case let pairs = pairs(its), !pairs.isEmpty { return await pile(its, pairs, focused: its.first { $0.id == focused }!, wanted: wanted) }
        let list = items.filter { $0.host.id != focused }.sorted { $0.z < $1.z }.map(\.host), last = items.first { $0.host.id == focused }!.host
        if !list.isEmpty {
            let want = Set(items.map(\.host.window)), t0 = sys.now(), same = list.contains { $0.pid == last.pid }
            // (Two pages of Safari's: the keys go with the one in front.)
            func there() -> Bool { let o = order(); return Set(o.prefix(want.count)) == want && (!same || o.first == last.window) && isFront(last.pid) && !covered() }
            if there() { return true }
            for h in list + [last] { fronted[h.pid] = t0 }
            let more = LastAsk()
            // (The other apps' right behind it, the moment its app has answered: asked only once the look below had seen it in
            // front, the page before stood in their places for a frame, 2026-12-23. A second page of its own app stays with the
            // look: two rounds of that pair on its one queue, the later called off half way, could leave the wrong one in front.)
            let rest = list.filter { $0.pid != last.pid }.map { ($0.ax, $0.pid, $0.window) }
            if !fronts(last.pid, last.window, last.ax, then: { for (ax, pid, window) in rest { ax.raiseNow(pid: pid, window: window) { !more.off } } }) {
                Task {
                    if last.isPage { await last.ax.makeMain(pid: last.pid, window: last.window) }
                    _ = await last.ax.frontmost(pid: last.pid) { true }
                    _ = await last.ax.raise(pid: last.pid, window: last.window) { !more.off }
                }
            }
            var asked = -1.0
            while sys.now() - t0 < 0.4, !quitting {
                if there() { more.off = true; return true }
                if desktopAway { more.off = true; letGo(); return true }
                if order().first == last.window, sys.now() - asked > 0.03 {
                    asked = sys.now()
                    for h in list where h.pid != last.pid { Task { _ = await h.ax.raise(pid: h.pid, window: h.window) { !more.off } } }
                    if list.contains(where: { $0.pid == last.pid }) {
                        // (Called off between the two, the other page stayed in front of the focused one: that one's always follows.)
                        Task {
                            let went = LastAsk()
                            for h in list where h.pid == last.pid { _ = await last.ax.raise(pid: h.pid, window: h.window, allowed: { !more.off }, then: { went.over = true }) }
                            _ = await last.ax.raise(pid: last.pid, window: last.window) { went.over || !more.off }
                        }
                    }
                }
                await sys.sleep(0.004)
            }
            more.off = true // (one that hangs had a dozen of these waiting for it, a second each)
            letGo() // (the screen: not held any longer for it)
            count("a split raised one by one")
        }
        for h in list + [last] { if await !bring(h, within: h === last ? nil : 0.8, goes: h === last, wanted: wanted) { absent.insert(h.id) } }
        return absent.isEmpty
    }

    // ---- a split's windows that lie partly under one another ----
    //
    // A pane goes smaller than its app does (`lies`): the rest of that window is under the pane beside it, or below it, and has
    // to stay under that one's window, with the keys as without them. macOS puts a window on top as its app comes in front, as
    // it's raised and at any click in it. So the ones on top are raised, and one under them is given the keys only
    // (`HostSystem.keysOnly`), its presses with them (PaneClickTap `under`). Without those calls a pane stops at its app's
    // own least size (`floor(of:)`) and none lies under another.
    typealias Pair = (low: Int, high: Int)
    private func pairs(_ all: [Host], asPlaced: Bool = false) -> [Pair] {
        guard sys.frontsAtOnce, all.count > 1 else { return [] }
        let page = placement.page, its = all.filter { !$0.card }
        let found = its.flatMap { h -> [Pair] in
            let want = aim(h), pane = h.rect ?? page
            var s = size(h, want)
            if asPlaced, h.asked == want, let now = sys.bounds(window: h.window)?.size { s = CGSize(width: max(s.width, now.width), height: max(s.height, now.height)) } // (its least not known yet)
            guard !fits(s, want) else { return [] }
            // (Never left of its pane, nor over it: followed, its place is the pane it had a moment ago. A slow app's, as large as
            // it was, went over the one beside it by that, each of the two under the other: raised in turn for 0.3 s, 2026-12-24.)
            let at = lies(h, s, want), left = min(0, at.x - want.minX), up = min(0, at.y - want.minY) // (`inside`)
            let f = CGRect(x: max(at.x - left, pane.minX - Self.crop) + left, y: pane.minY + up, width: s.width, height: at.y - up + s.height - pane.minY)
            return its.filter { $0 !== h && ($0.rect ?? page).insetBy(dx: Self.crop + 2, dy: Self.crop + 2).intersects(f) }.map { (h.window, $0.window) }
        }
        // (A preview's card over all of it.)
        return found.isEmpty ? [] : found + all.filter(\.card).flatMap { c in its.map { ($0.window, c.window) } }
    }
    private func keysOnly(_ pid: pid_t, _ window: Int) -> Bool {
        let others = visible.keys.compactMap { hosts[$0] }.filter { $0.pid == pid && $0.window != window }.map(\.window)
        keysTo = window
        keysAsks += 1
        guard sys.keysOnly(pid: pid, window: window, from: others) else { return false }
        if !others.isEmpty { keysStay(pid, window, others) }
        return true
    }
    // Between two windows of one app, looked at after: an app still at its own coming in front gives them to the one it had as
    // its main one again.
    private var keysAsks = 0
    private func keysStay(_ pid: pid_t, _ window: Int, _ others: [Int]) {
        let mine = keysAsks
        Task {
            for wait in [0.06, 0.12, 0.25] {
                await sys.sleep(wait)
                @MainActor func still() -> Bool { mine == keysAsks && keysTo == window && isFront(pid) && !quitting && !hidden && !desktopAway && shown.flatMap({ hosts[$0] })?.window == window }
                guard still(), let ax = hosts.values.first(where: { $0.pid == pid })?.ax else { return }
                if let has = await ax.focusedWindow(pid: pid), others.contains(has), still() { count("keys asked for again"); _ = sys.keysOnly(pid: pid, window: window, from: others) }
            }
        }
    }
    // The pane in use lies under the one beside it, and the front app is another's, or the keys with its other window: macOS
    // brings the window on top of a Desktop it comes to. That pane's again.
    private func keysToUnder() async {
        guard let id = shown, let h = hosts[id], isUnder(h.window), let f = visible.keys.compactMap({ hosts[$0] }).first(where: { isFront($0.pid) }) else { return }
        let has = await f.ax.focusedWindow(pid: f.pid)
        guard has != h.window, shown == id, !held, !switching, !hidden, !quitting, !desktopAway, isFront(f.pid), visible.keys.contains(where: { hosts[$0]?.window == has }) else { return }
        fronted[h.pid] = sys.now()
        _ = keysOnly(h.pid, h.window)
    }
    // Away from Margin's Desktop: of two pages of one app the one on top is that app's main one. As the Desktop comes again macOS
    // puts the main one over the other: the rest of a pane's window lay over the pane beside it for 50 ms, 2026-12-24.
    // With the Dock up macOS cuts a window above it as it becomes the main one: the Dock comes back after (`madeMain`).
    private func topIsMain() {
        let its = visible.keys.compactMap { hosts[$0] }, pairs = pairs(its)
        guard !pairs.isEmpty else { return }
        for (pid, all) in Dictionary(grouping: stacked(its, pairs, focused: shown), by: \.pid) where all.count > 1 {
            making += 1
            Task { await all[0].ax.makeMain(pid: pid, window: all[0].window); making -= 1 }
        }
    }
    private var making = 0
    func madeMain() async {
        let t0 = sys.now()
        while making > 0, sys.now() - t0 < 0.1 { await sys.sleep(0.004) }
    }
    private func isUnder(_ window: Int) -> Bool { visible.count > 1 && pairs(visible.keys.compactMap { hosts[$0] }).contains { $0.low == window } }
    private static func lie(_ pairs: [Pair], _ order: [Int]) -> Bool {
        pairs.allSatisfy { p in order.firstIndex(of: p.high).flatMap { h in order.firstIndex(of: p.low).map { h < $0 } } ?? true }
    }
    // The front one first: the one with the keys as far up as it may lie.
    private func stacked(_ its: [Host], _ pairs: [Pair], focused: HostID?) -> [Host] {
        var left = its.sorted { ($0.id == focused ? 1 : 0, visible[$0.id]?.z ?? 0) > ($1.id == focused ? 1 : 0, visible[$1.id]?.z ?? 0) }, out: [Host] = []
        while !left.isEmpty {
            let i = left.firstIndex { h in !pairs.contains { p in p.low == h.window && left.contains { $0.window == p.high } } } ?? 0
            out.append(left.remove(at: i))
        }
        return out
    }
    // All of them in front of everything else, each under the one it lies under, and `last` with the keys.
    private func pile(_ its: [Host], _ pairs: [Pair], focused last: Host, wanted: (@MainActor () -> Bool)?, again: Bool = false) async -> Bool {
        guard !hidden else { return true }
        let all = Set(its.map(\.window)), t0 = sys.now(), full = stacked(its, pairs, focused: last.id), off = LastAsk()
        func lie() -> Bool { let o = order(); return Set(o.prefix(all.count)) == all && Self.lie(pairs, o) && !covered(all) }
        defer { repiled?() }
        func until(_ seconds: Double, _ so: () -> Bool) async -> Bool {
            let from = sys.now()
            while !so() { if sys.now() - from > seconds || quitting || hidden || desktopAway { return false }; await sys.sleep(0.004) }
            return true
        }
        // (No longer than one that answers takes; the second time as long as a busy one does.)
        func lifts(_ h: Host) async {
            var done = false
            Task { _ = await h.ax.raise(pid: h.pid, window: h.window) { !off.off }; done = true }
            _ = await until(again ? 0.6 : 0.15) { done }
            repiled?()
        }
        if !lie() {
            // (All in front, one of them over what it has to be under: only what goes over that one is raised. All four raised for
            // one's Dock icon took 0.4 s, each of them the front app in turn, 2026-12-24.)
            var list = full
            if case let o = order(), Set(o.prefix(all.count)) == all, !covered(all) {
                var up = Set(pairs.filter { !Self.lie([$0], o) }.map(\.high))
                while case let more = Set(pairs.filter { up.contains($0.low) }.map(\.high)).subtracting(up), !more.isEmpty { up.formUnion(more) }
                list = full.filter { up.contains($0.window) }
            }
            // (Right by this second look: the last raise landed between the two. It crashed there, 2026-12-24.)
            if list.isEmpty { list = [full[0]] }
            for h in list + [last] { fronted[h.pid] = t0 }
            // The top one in front: enough when only that was wrong. (The ones under it raised as well, each app does that a
            // moment after it answers, by then for the front app or not: in the wrong place again, 3 times over, 2026-12-24.)
            _ = sys.becomesFront(pid: list[0].pid, window: list[0].window)
            await lifts(list[0])
            if await !until(0.04, lie) {
                // Those of the others go right under its app's, so the lowest first.
                for h in list.dropFirst().reversed() { await lifts(h) }
                if list.dropFirst().contains(where: { $0.pid == list[0].pid }) { await lifts(list[0]) }
                _ = await until(0.06, lie)
                await sys.sleep(0.016)
            }
            if await !until(0.06, lie) {
                letGo() // (the screen: not held any longer for it)
                count("a pile made one by one")
                for h in full.reversed() where !quitting && !hidden && !desktopAway && wanted?() != false {
                    _ = sys.becomesFront(pid: h.pid, window: h.window)
                    await lifts(h)
                    _ = await until(again ? 0.6 : 0.15) { order().first == h.window }
                }
                _ = await until(0.06, lie)
            }
            off.off = true
        }
        if quitting || hidden || desktopAway { return true }
        keysTo = last.window
        // (In front already, and the only one of its app here: whatever window of its own has the keys keeps them.)
        if isFront(last.pid), !its.contains(where: { $0 !== last && $0.pid == last.pid }) { Task { await sys.sleep(0.03); await rekey(last.pid) } } else {
            fronted[last.pid] = sys.now()
            _ = keysOnly(last.pid, last.window)
            _ = await until(0.1) { isFront(last.pid) }
        }
        func missing() -> [Host] { let o = order().prefix(all.count); return its.filter { !o.contains($0.window) } }
        // (An app that has only just started can be slower than all that: a split's pane said its app couldn't be opened, with
        // its window there, 2026-12-24. As long as each is given by itself, `bring`; then all in their order again.)
        if !again, case let late = missing(), !late.isEmpty, wanted?() != false {
            letGo()
            count("a pile waited for its last")
            note("\(late.map { "\($0.id)" }.joined(separator: ", ")): not in front yet, asked again (in front: \(order().prefix(all.count + 2)), \(sys.frontApp() ?? 0))")
            for h in late {
                fronted[h.pid] = sys.now()
                _ = sys.becomesFront(pid: h.pid, window: h.window)
                h.ax.raiseNow(pid: h.pid, window: h.window) { true }
                _ = await until(0.8) { order().prefix(all.count).contains(h.window) || !sys.processRuns(pid: h.pid) }
            }
            return await pile(its, pairs, focused: last, wanted: wanted, again: true)
        }
        absent = Set(missing().map(\.id))
        return absent.isEmpty
    }
    // What's shown in that order, by whoever is in front now: one of them, or Margin (raised only then).
    private func piled(asPlaced: Bool = false) async {
        let its = visible.keys.compactMap { hosts[$0] }, pairs = pairs(its, asPlaced: asPlaced)
        guard !pairs.isEmpty, !Self.lie(pairs, order()), let f = sys.frontApp() else { return }
        if let h = its.first(where: { $0.id == shown && $0.pid == f }) ?? its.first(where: { $0.pid == f }) { _ = await pile(its, pairs, focused: h, wanted: nil) } else if f == own {
            for h in stacked(its, pairs, focused: shown).reversed() { h.ax.raiseNow(pid: h.pid, window: h.window) { true } }
        }
    }
    // Out of that order (an app that raised its window, ⌘Tab to it, its Dock icon): put right, a few times only: six at once, then
    // three more with time between. (Its Desktop just opened on another display, macOS took none of the six within 0.2 s, and a
    // pane stood empty for the 5 s till the next, 2026-12-25.)
    private var mends = (tries: 0, from: -10.0, last: -10.0), mendAgain: Task<Void, Never>?
    private func mend() {
        guard !quitting, !held, !switching, !parted, let f = sys.frontApp(), f == own || visible.keys.contains(where: { hosts[$0]?.pid == f }) else { return }
        if sys.now() - mends.from > 5 { mends = (0, sys.now(), sys.now()) }
        guard mends.tries < 6 || mends.tries < 9 && sys.now() - mends.last >= 0.3 else {
            guard mends.tries < 9, mendAgain == nil else { return }
            mendAgain = Task {
                await sys.sleep(max(0, 0.31 - (sys.now() - mends.last)))
                mendAgain = nil
                if !quitting { look() }
            }
            return
        }
        (mends.tries, mends.last) = (mends.tries + 1, sys.now())
        count("a split's windows piled again")
        if besideFilm != nil { Task { _ = await toBeside() } } else { raiseShown() }
        lookSoon()
    }

    // Not now: macOS lifts a window with the menu opened in it (its suggestions as one types, a caret's helper window), and
    // putting that right has another app in front for 0.1 s: the menu closes, a key typed then is that app's. So once it's
    // closed and the keys and the mouse button rest. Until then the rest of that window is over the pane beside it.
    private var mendWait: Task<Void, Never>?
    // One app's two windows (two pages) go right at once: it stays the front app, its menu open.
    private func mendsLater(_ list: [ServerWindow], _ its: Set<pid_t>, _ pairs: [Pair]) -> Bool {
        func busy(_ l: [ServerWindow]) -> Bool {
            sys.typing || sys.buttonsDown || l.contains { $0.layer == Int(CGWindowLevelForKey(.popUpMenuWindow)) && its.contains($0.pid) && $0.alpha > 0 }
        }
        guard busy(list) else { return false }
        if mendWait == nil {
            let all = visible.keys.compactMap { hosts[$0] }, wrong = pairs.filter { !Self.lie([$0], list.map(\.number)) }
            let own = sys.typing || sys.buttonsDown ? [] : all.filter { h in wrong.contains { p in p.high == h.window && all.contains { $0.window == p.low && $0.pid == h.pid } } }
            let last = shown.flatMap { hosts[$0] }
            for h in own { h.ax.raiseNow(pid: h.pid, window: h.window) { true } }
            mendWait = Task {
                while !quitting, !hidden, sys.onScreenWindows().map(busy) != false { await sys.sleep(0.05) }
                mendWait = nil
                // (Raised it's its app's key one too.)
                if let h = last, visible[h.id] != nil, own.contains(where: { $0.pid == h.pid }), isFront(h.pid), !hidden, !quitting { keysTo = h.window; note("the keys back to \(h.id): its menu closed, \(keysOnly(h.pid, h.window))") }
                look()
            }
        }
        return true
    }

    private struct Item { let host: Host; let rect: CGRect?; let role: HostRole; let z: Int }

    // ---- the screen held still ----

    // From a pick that changes how the page is laid out until it's shown, every window there already (margin-core
    // session/screen.rs): its row and the split's lines are drawn at once, a page's tab changes where it is, and only then the
    // windows move. The split's line lay over the page before for 130 ms (2026-12-23). And by a step of `present` for itself. Let
    // go with the last of them, and half a second after the first whatever has come by then.
    private var holds: Set<Int> = [], lastHold = 0, heldAt = 0.0
    private func hold() -> Int? {
        if holds.isEmpty || !sys.freezeLive {
            holds = []
            guard sys.freeze() else { return nil }
            heldAt = sys.now()
        }
        lastHold += 1
        holds.insert(lastHold)
        return lastHold
    }
    // (All of them: something's to be seen now.)
    private func letGo() {
        holds = still.map { [$0] } ?? []
        if holds.isEmpty, sys.freezeLive { sys.reveal() }
    }
    private func letGo(_ token: Int) { if holds.remove(token) != nil, holds.isEmpty { letGo() } }
    // Margin's own last changes in, and a frame for all of it to be drawn behind the hold. (Let go in the same moment, a split
    // came with one half a frame late now and then, 2026-12-23.)
    private func drawnBehind() async {
        await drawn()
        CATransaction.flush()
        await sys.sleep(0.018)
    }
    private func letGo(drawn token: Int) async {
        if holds == [token] { await drawnBehind() }
        letGo(token)
    }
    // A window's opened first: its loader is what's seen, so not before that's on the screen (the bare ground was, for a frame,
    // 2026-12-23). `held`: as the opening began; a pick made since keeps its own.
    private func letGoLoading(_ held: Set<Int>) async {
        guard !holds.isDisjoint(with: held) else { return }
        await drawnBehind()
        for token in held { letGo(token) }
    }
    // (Not over another app, or on another Desktop. Several picks one after the other: a new one no more once it's held for long.)
    // (`most`: a browser's last windows opened before its toolbar comes, over the page, take longer: `lastWindows`. macOS lets go
    // by itself at two seconds.)
    func holdPick(most: Double) -> Int? {
        guard sys.frontsAtOnce, !hidden, !quitting, !desktopAway, inFront.map({ $0 == own || pids.contains($0) }) != false,
              holds.isEmpty || !sys.freezeLive || sys.now() - heldAt < 0.3, let token = hold() else { return nil }
        let since = heldAt
        Task { await sys.sleep(max(0, since + most - sys.now())); if heldAt == since, holds.contains(token) { letGo() } }
        return token
    }
    // One already on goes on for what comes next, as long as any.
    private func joinHold() -> Int? {
        guard !holds.isEmpty, sys.freezeLive, let token = hold() else { return nil }
        let since = heldAt
        Task { await sys.sleep(max(0, since + 0.5 - sys.now())); if heldAt == since, holds.contains(token) { letGo() } }
        return token
    }
    func releasePick(_ token: Int) async { if holds.contains(token) { await letGo(drawn: token) } }
    // A split's panes about to be drawn at other places (a divider let go, an arrow, another order): as they were until each
    // window is there. (Two black frames, then the rest of the one with the keys over the pane beside it, 2026-12-24.)
    private var relaying: Int?
    func panesMove() {
        guard visible.count > 1, !following, relaying == nil, holds.isEmpty, let token = holdPick() else { return }
        relaying = token
        Task { await sys.sleep(0.3); if relaying == token { relaying = nil; await releasePick(token) } } // (nothing to place)
    }

    // What's behind an app coming in front, from the page's new hole to its window there (MarginWindowController `stand`).
    // One app was seen round another for a few frames at a switch to a smaller one, and a larger one through the hole of the
    // smaller (2026-12-23). `no`: it takes the very place of the one before, in one frame. `keep`: these stay as they are
    // until it's there (what comes covers all of them). `over`: else, Margin's ground over all it holds but these.
    enum Coming: Equatable { case no, over([Int]), keep([Int]) }
    private func comes(_ items: [Item], room: Bool) -> Coming {
        let olds = visible.keys.compactMap { hosts[$0] }, news = items.map(\.host.window)
        guard !olds.isEmpty, Set(olds.map(\.window)) != Set(news) else { return .no }
        if sys.frontsAtOnce { return olds.count == 1 && news.count == 1 && !room ? .no : .keep(olds.map(\.window)) }
        func part(_ h: Host, _ rect: CGRect?) -> CGRect { (sys.bounds(window: h.window) ?? .zero).intersection(rect ?? placement.page) }
        let new = items.map { part($0.host, $0.rect) }, before = olds.map { part($0, visible[$0.id]?.rect) }
        if new.count == 1, before.count == 1, near(before[0], new[0]) { return .no }
        let fills = zip(items, new).allSatisfy { near($1, $0.rect ?? placement.page) }
        // (A small app, in the middle of the page, isn't left cut in two by a split's divider.)
        let whole = new.count == 1 || olds.allSatisfy { near(part($0, visible[$0.id]?.rect), visible[$0.id]?.rect ?? placement.page) }
        return items.contains { visible[$0.host.id] != nil } || fills && whole ? .keep(olds.map(\.window)) : .over(news)
    }

    // `covered`: the ones not seen yet have their loaders over them until they're here.
    private func present(_ items: [Item], focused: HostID, covered: Bool, from: pid_t?, wanted: (@MainActor () -> Bool)?) async -> (step: HostStep, why: String)? {
        turn += 1
        changedAt = sys.now()
        if case let its = asleep.intersection(items.map(\.host.pid)), !its.isEmpty { asleep.subtract(its); await hide(false, its) }
        for i in items { (i.host.rect, i.host.role) = (i.rect, i.role); goneThere(i.host.id) }
        together(Set(items.map(\.host.id)))
        for i in items { comesHere(i.host) }
        mark(items.map(\.host), focused: focused)
        remember(besides: Set(items.map(\.host.id)))
        // (The ones out of sight set in place there; one that's seen already only once the page has its new holes.)
        let staying = items.map(\.host).filter { visible[$0.id] != nil }, before = (visible, shown)
        placedAll = await placeAll(items.map(\.host).filter { visible[$0.id] == nil })
        for i in items { await readButtons(i.host) }
        guard !quitting, wanted?() != false else { staysPut(); return (.superseded, "another item was picked") }
        // (What's left of a split only grows: over the place of the others first, the page's new hole then. The hole first
        // showed the page's bare ground there for 70 ms, 2026-12-23.)
        let grows = staying.count == items.count && visible.count > items.count && items.allSatisfy { i in
            (i.rect ?? placement.page).insetBy(dx: -1, dy: -1).contains(visible[i.host.id]?.rect ?? placement.page)
        }
        // (A small app, in the middle of the page: the one before was seen round it for a frame, and a split's through the page's
        // hole for it for three, a piece of a map where the Calculator was to come; the next one through its hole as it went.
        // Held still as below, 2026-12-23.)
        func small(_ window: Int, _ rect: CGRect?) -> Bool { sys.bounds(window: window).map { isSmall($0.size, rect ?? placement.page) } ?? false }
        let olds = visible.compactMap { id, v in hosts[id].map { ($0.window, v.rect) } }
        let room = items.count == 1 && (small(items[0].host.window, items[0].rect) || olds.count == 1 && small(olds[0].0, olds[0].1))
        let news = items.map(\.host.window)
        var how = covered || grows ? .no : comes(items, room: room)
        // (One item before, a split now: its windows asked for with the page's new holes, not two frames after them. They take
        // as long to come as the page to draw, and the split's lines lay over the page before meanwhile.
        // And better, the screen held still from before those holes until all its windows are in and the page has drawn: they come
        // one app at a time, and the page before stood in the second one's place for a frame, 4 of 4 (2026-12-23). Not with an
        // app of Stage Manager's among them: it takes up to 0.35 s to come in, `inPlace`.
        // Nor with the person in another app by now. A pick's hold is let go for those two.)
        // (All of them in view already, on the stage or beside it: none has to come in. Nor another page of a browser that's on
        // it, Firefox: let go for that one, the lower page's own title bar was seen for 70 ms as a split was left, 2026-12-26.)
        let there = Set(visible.keys.compactMap { hosts[$0]?.pid })
        let never = hides && items.contains { visible[$0.host.id] == nil && !there.contains($0.host.pid) } && items.contains { staged($0.host.pid) } || left(since: from)
        if never { letGo() }
        let mine = how != .no && (items.count > 1 || room) && sys.frontsAtOnce && !never ? hold() : nil, still = mine != nil
        defer { if let mine { letGo(mine) } }
        if room, !still, sys.frontsAtOnce, visible.count == 1 { how = .no }
        if case .keep(let olds) = how { expects?(news + olds.filter { !news.contains($0) }) } else { expects?(news) }
        if how != .no { coming?(how); take(items, focused); if !still, before.0.count > 1 || items.count == 1 { await drawn() } }
        await haveHid(Set(items.map(\.host.pid)))
        // (The person in another app by now: it takes its place in Margin, and theirs stays in front with its keys.)
        let gone = left(since: from)
        let unseen = Set(items.filter { let h = $0.host; return sys.isHidden(pid: h.pid) == true || sys.orderedIn(window: h.window) == false || unseenDockless(h.pid, h.window) }.map(\.host.pid))
        if gone {
            // (That one's window over Margin: on every stage first, `holdsItsStage`.)
            if hides, sys.marksStages, !parted, case let its = unseen.filter(staged), !its.isEmpty { beside.formUnion(its); stays?() }
            if !unseen.isEmpty || !sys.marksStages && hides { await hide(false, sys.marksStages ? unseen : Set(items.map(\.host.pid))) }
        } else if hides {
            if case let its = unseen.filter({ !staged($0) }), !its.isEmpty { await hide(false, its) }
            await inPlaceOf(items.map(\.host), focused: focused)
        } else if !unseen.isEmpty { await hide(false, unseen) }
        if gone {
            count("shown with another app in front")
            note("\(focused): there with another app in front (pid \(inFront ?? 0)): in its place, that one left in front")
            let its = items.map(\.host)
            for h in stacked(its, pairs(its), focused: focused).reversed() { _ = await h.ax.raise(pid: h.pid, window: h.window) { true } }
        }
        await rights(items.map(\.host).filter { unseen.contains($0.pid) })
        let came = gone ? true : await bring(items, focused: focused, wanted: wanted)
        await rights(items.map(\.host).filter { unseen.contains($0.pid) })
        if let mine, came {
            // (One in view before, another tab of a split's page: in its part before it's seen again.)
            if !staying.isEmpty { placedAll = await placeAll(staying) && placedAll }
            coming?(.no)
            await letGo(drawn: mine)
        }
        guard came else {
            letGo()
            if how != .no { (visible, shown) = before; coming?(.no); say(several: true); raiseShown(anyway: true) }
            staysPut()
            // (Its app is the front one all the same, with the keys, and nothing of it is seen: what's shown has them again, out of
            // Stage Manager's strip or hiding if it went there. For a pick since then too: another tab of the page shown asks
            // for no window.)
            if let s = shown, let h = hosts[s], !quitting {
                expects?(visible.keys.compactMap { hosts[$0]?.window })
                await backInPlace(visible.keys.compactMap { hosts[$0] }, focused: s)
                if !news.contains(h.window) { _ = await bring(h, wanted: wanted) }
                for h in Array(visible.keys).compactMap({ hosts[$0] }) { await withItsOwn(h) }
            } else { expects?([]); await keysSeen() }
            return wanted?() == false ? (.superseded, "another item was picked") : (.place, "its window didn't come in front")
        }
        if grows { placedAll = await placeAll(staying) }
        if how == .no { take(items, focused) } else { coming?(.no); expects?(news) }
        for id in before.0.keys where visible[id] == nil { hosts[id]?.phase = .parked; emit(.parked(id)) }
        for i in items { i.host.phase = .shown }
        changedAt = sys.now()
        await raisePopups(popupsBehind())
        for i in items.sorted(by: { ($0.host.id == focused ? 1 : 0) < ($1.host.id == focused ? 1 : 0) }) { await withItsOwn(i.host) }
        let new = gone ? [] : items.map(\.host).filter { $0.isSafari && !$0.keyed }
        for h in new { h.keyed = true }
        if !new.isEmpty { Task { _ = await focusPages(new.map(\.id)); await checkBare(new) } }
        if !staying.isEmpty, !grows {
            if !still { placedAll = await placeAll(staying) && placedAll }
            say(several: visible.count > 1)
        }
        // (A page after an app that was on every stage: nothing hid that one, and it slid along to the next Desktop at a swipe.)
        if hides, !beside.subtracting(starting.keys).isSubset(of: Set(items.map(\.host.pid))) { tidyStages() }
        return nil
    }
    // Its window on another Desktop than Margin's, dragged there in Mission Control, or left there by a Margin that crashed: on
    // Margin's again. (Its process is Margin's Desktop's already, and saying so again moves nothing: off it first.)
    private func comesHere(_ h: Host) {
        guard let space = ownDesktop?(), space != 0, !beside.contains(h.pid), !(roams && h.ofSafari), !pidsApart.contains(h.pid), let its = sys.spaces(window: h.window), let there = its.first,
              !its.contains(space), sys.spaceType(there) == ManagedSpace.desktopType else { return }
        count("brought to Margin's Desktop")
        note("\(h.id): its window on another Desktop (\(there)): on Margin's again")
        _ = sys.assign(h.app, to: 0)
        _ = sys.assign(h.app, to: space)
    }
    // A pick given up, or one that failed: what's shown keeps the place it has. (A split given up for another tab of its page's:
    // that one asks for no window, and the next placing put the page at the half it was to have, 2026-12-23.)
    private func staysPut() { for (id, v) in visible { if let h = hosts[id] { (h.rect, h.role) = (v.rect, v.role) } } }
    // An app's other windows (its settings, a dialog) go with it and come back over it. (A page's: `popupsBehind`.)
    private func remember(besides kept: Set<HostID> = []) {
        let olds = visible.keys.filter { !kept.contains($0) }.compactMap { hosts[$0] }.filter { !$0.isSafari }
        guard !olds.isEmpty, let list = sys.onScreenWindows() else { return }
        let pages = Set(hosts.values.map(\.window))
        for h in olds { h.over = list.prefix { $0.number != h.window && $0.number != marginWindow }.filter { $0.pid == h.pid && $0.isWindow && !pages.contains($0.number) }.map(\.number) }
    }
    private func withItsOwn(_ h: Host) async {
        let its = h.over.filter { sys.orderedIn(window: $0) == true }
        h.over = []
        for n in its.reversed() { await raise(h.pid, n, h.ax) }
    }
    // The page's new holes on the screen, by its own word (two frames), before the windows they're for. With the screen held
    // still it's given longer, nobody sees it wait: it once took 250 ms to draw a split's first loaders, and the split without
    // them was seen for 150 ms (2026-12-23).
    private func drawn() async {
        guard sys.frontsAtOnce, let layout = layoutDrawn?() else { return }
        let until = max(sys.now() + 0.06, sys.freezeLive ? heldAt + 0.4 : 0)
        while !layout.drawn(), sys.now() < until, !quitting { await sys.sleep(0.002) }
    }
    // What the page shows, and its holes with it.
    private func take(_ items: [Item], _ focused: HostID) {
        let several = visible.count > 1
        visible = Dictionary(uniqueKeysWithValues: items.map { ($0.host.id, HostVisible(rect: $0.rect, role: $0.role, z: $0.z)) })
        shown = focused
        say(several: several)
    }
    private var placedAll = true

    // Stage Manager on: an app with a Dock icon flies in from its strip and the one before flies out (0.7 s) unless that
    // one is hidden as the other comes in front. So one that isn't shown is hidden as another such comes. One with no Dock
    // icon has no stage, and is left be. (With public calls only macOS isn't asked which is which: every one of them.)
    var hides: Bool { sys.stageManager }
    func staged(_ pid: pid_t) -> Bool { !sys.marksStages || sys.policy(pid: pid) == .regular }
    // Two such side by side: Stage Manager takes one off for the other, unless that's on every Desktop, and so on every stage
    // (StageStay). One of them has the stage itself, as an app alone has: the one there already, or the one that comes in front
    // as they come. The others are `beside` it. Taken off again, one goes to the strip: so it stays there until it's out of sight.
    // (All of them on every stage, it was nobody's: put back on Margin's Desktop at a swipe, the front one went to the strip
    // with the others, 2026-12-24.)
    private(set) var beside: Set<pid_t> = []
    func onEveryStage(_ pid: pid_t) { if sys.marksStages, hides { beside.insert(pid); stays?() } }
    private func mark(_ its: [Host], focused: HostID) {
        let some = Set(its.map(\.pid).filter { sys.marksStages && staged($0) }), seen = seenStaged
        guard some.count > 1 else { return }
        let away = Set(its.filter { sys.isHidden(pid: $0.pid) == true || inStrip($0) }.map(\.pid))
        let there = some.first { seen.contains($0) && !beside.contains($0) && !away.contains($0) }
        let has = there ?? hosts[focused].flatMap { some.contains($0.pid) && away.contains($0.pid) ? $0.pid : nil }
        let next = beside.union(some).subtracting(has.map { [$0] } ?? [])
        guard next != beside else { return }
        beside = next
        stays?()
    }
    private var seenStaged: Set<pid_t> { Set(visible.keys.compactMap { hosts[$0]?.pid }.filter(staged)) }
    // Some of several about to come out of hiding with none made the front one: on every stage first, or it lands in the strip.
    private func stand(_ its: Set<pid_t>) {
        guard sys.marksStages, hides, case let seen = seenStaged, seen.count > 1, !seen.intersection(its).isSubset(of: beside) else { return }
        beside.formUnion(seen.intersection(its))
        stays?()
    }
    // Just started: hidden first (Margin's loader is over it still), as it comes in like any other then.
    func offStages(_ pid: pid_t) async {
        guard beside.contains(pid), !visible.keys.contains(where: { hosts[$0]?.pid == pid }) else { return }
        if hides, sys.policy(pid: pid) == .regular {
            // (Hidden as the active one, Stage Manager's empty stage makes the Finder active.)
            if isFront(pid) { await keysHome() }
            if !pidsApart.contains(pid) { await hide(true, [pid]) }
        }
        beside.remove(pid)
        stays?()
    }
    // Another Space shown, or Margin's again. What's on every Desktop would be seen on another one too: hidden there. (Never
    // seen in another app's full screen: it stays as it is.)
    private var elsewhere = false, tucked: Set<pid_t> = []
    var marked: Set<pid_t> { quitting || parted ? [] : beside }
    // From a swipe's first moment (SwipeTap, which has put them back on Margin's Desktop by then) until the person is here
    // again, or it's given up. Off every stage, two of them can't both stay: the one in front has it from then on, and slides
    // away with its Desktop as any window does; the others are hidden at once, their panes filled (`fills`, PaneFill). With none
    // of them in front, or the stage nobody's, Stage Manager puts them all in its strip: all hidden then.
    private var swiped = false, swipes = 0, isHere = true
    private var parted: Bool { elsewhere || swiped }
    var hearsSwipes: Bool { isHere && !quitting && !hidden && !beside.isEmpty && hides }
    // Whether there's another Desktop on either side of Margin's.
    var besides: (left: Bool, right: Bool) { sys.spaces(window: marginWindow)?.first.flatMap { sys.besides(space: $0) } ?? (false, false) }
    var fills: ((Set<Int>) -> Void)?
    // The windows in a full screen of their own while Margin's Desktop is shown: their places are empty.
    var fulls: ((Set<Int>) -> Void)?
    var overview: () -> Bool = { false } // Mission Control is open (MarginWindows `isHeld`)
    var landing: () -> Bool = { false } // closed on Margin's Desktop, the windows still on their way back (MarginWindows `isLanding`)
    // All that's shown at its own size and place again, as the window server draws it.
    func landed() -> Bool {
        guard let list = sys.onScreenWindows() else { return true }
        func there(_ n: Int) -> Bool {
            guard let real = sys.bounds(window: n) else { return true } // (gone)
            guard let seen = list.first(where: { $0.number == n })?.bounds else { return false }
            return abs(seen.width - real.width) < 4 && abs(seen.minX - real.minX) < 4 && abs(seen.minY - real.minY) < 4
        }
        return there(marginWindow) && visible.keys.compactMap { hosts[$0] }.allSatisfy { there($0.window) }
    }
    // It's closed, on whichever Desktop.
    func overviewOver() { if swiped, tucked.isEmpty { onSpace(here: isHere) } }
    func swipeBegan() {
        swipes += 1
        guard hearsSwipes else { return }
        // (Inside Mission Control: on Margin's Desktop alone, and nothing else till it's closed, `overviewOver`.)
        if overview() {
            guard !swiped else { return }
            swiped = true
            stays?()
            return
        }
        // (Its end never heard: not left so.)
        let mine = swipes
        Task { await sys.sleep(5); if mine == swipes { swipeEnded(givenUp: true) } }
        guard !swiped else { return }
        swiped = true
        stays?()
        // (One given the keys only, under the panes beside it, never had the stage: the one on top has. Both gone to the strip, 2026-12-24.)
        let seen = seenStaged, top = order().first.flatMap { n in hosts.values.first { $0.window == n }?.pid }
        let has = shown.flatMap({ hosts[$0] }).map { isUnder($0.window) && isFront($0.pid) } == true ? top : inFront
        let front = seen.isSubset(of: beside) ? nil : has.flatMap { seen.contains($0) ? $0 : nil }
        var its = beside.filter { pids.contains($0) && starting[$0] == nil && (seen.contains($0) || sys.isHidden(pid: $0) == false) }
        if seen.count > 1 { its.formUnion(seen) }
        if let front { its.remove(front); beside.remove(front); beside.formUnion(its.intersection(seen)) }
        guard !its.isEmpty else { return }
        // (The front app first: with that one hidden macOS made this one it, and went back to its Desktop, Margin's.)
        if let front, !isFront(front), let n = order().first { fronted[front] = sys.now(); _ = sys.becomesFront(pid: front, window: n) }
        tucked = its
        fills?(Set(visible.keys.compactMap { hosts[$0] }.filter { its.contains($0.pid) }.map(\.window)))
        Task { await serial { if parted { await hide(true, its) } } }
    }
    // An app in front with windows on another Desktop only (⌘Tab, its Dock icon): macOS goes there now, as at a swipe.
    private func goesAway(to pid: pid_t) -> Bool {
        guard hearsSwipes, !swiped, sys.goesToWindows, let here = sys.spaces(window: marginWindow)?.first else { return false }
        let its = (sys.serverWindows(pid: pid) ?? []).filter(\.isWindow).compactMap { sys.spaces(window: $0.number) }.filter { !$0.isEmpty }
        // (One of them in view, on another display: macOS goes nowhere. A split came back in front a second after the click over there, 2026-12-25.)
        guard !its.isEmpty, !its.contains(where: { $0.contains(here) }) else { return false }
        let mine = placement.display
        return sys.onScreenWindows()?.contains { $0.pid == pid && $0.isWindow && !mine.contains(CGPoint(x: $0.bounds.midX, y: $0.bounds.midY)) } != true
    }
    // The fingers are off. A swipe that goes through changes the Desktop half a second later; one given up is back by then.
    func swipeEnded(givenUp: Bool) {
        guard swiped, !overview() else { return }
        let mine = swipes
        Task {
            await sys.sleep(givenUp ? 0.35 : 0.7)
            guard mine == swipes, swiped, !quitting, !desktopAway, !overview() else { return }
            swiped = false
            untuck()
        }
    }
    // What was hidden as the person left, in its place again. (Hidden by Margin itself: nothing to wait for. Another app's
    // window over Margin stays in front.)
    private func untuck() {
        let its = tucked.intersection(visible.keys.compactMap { hosts[$0]?.pid }), mine = swipes, over = !its.isEmpty && foreignOver
        tucked = []
        if over { stand(its) } else if let id = shown, !its.isEmpty { mark(visible.keys.compactMap { hosts[$0] }, focused: id) }
        stays?()
        guard !its.isEmpty else { fills?([]); return }
        if !over { comeBack(looked: true) }
        // (Out of hiding they're over all of that level, Margin's page too while another app is in front: under it again.)
        let back = over ? Task { await serial { await hide(false, its) }; restack?() } : returning
        Task {
            await back?.value
            await backThere(its, mine)
            if mine == swipes { fills?([]) }
        }
    }
    // Each of them in its place again, its pane filled until it is. What nothing came of (a switch was on its way) is asked
    // for again, and so is one Stage Manager has in its strip, the one in front too: once in thirty times it put half a split
    // there as the Desktop was picked in Mission Control, the pane plain from then on (2026-12-24).
    private func backThere(_ its: Set<pid_t>, _ mine: Int) async {
        var from = sys.now(), well: Double?, tries = 0, righted: Double?
        func away() -> [Host] {
            visible.keys.compactMap { hosts[$0] }.filter { its.contains($0.pid) && (sys.isHidden(pid: $0.pid) == true || sys.orderedIn(window: $0.window) == false) || offStage($0, by: 0.99) }
        }
        // (Out of hiding macOS has a window whole on its display: one cut at the page's end, with no room for the least each
        // takes, stood that much too far in till the next look, 46 points for 0.4 s, 2026-12-24.)
        func moved() -> [Host] {
            visible.keys.compactMap { hosts[$0] }.filter { its.contains($0.pid) && isOff($0) != nil }
        }
        func still() -> Bool { mine == swipes && !parted && !hidden && !quitting && !desktopAway }
        while still(), case let left = away(), case let now = sys.now() {
            let off = left.isEmpty && now - (righted ?? now) < 0.4 ? moved() : []
            fills?(Set((left + off).map(\.window)))
            if !off.isEmpty {
                well = nil
                if righted == nil {
                    righted = now
                    _ = await serial { still() ? await placeAll(off) : true }
                }
            } else if left.isEmpty {
                well = well ?? now
                if now - well! > 0.25 { return }
            } else {
                well = nil
                if landing() { from = now }
                // (One still hidden at once; one drawn small may be on its way back by itself.)
                if tries < 3, now - from > 0.35 || tries == 0 && left.contains(where: { sys.isHidden(pid: $0.pid) == true }) {
                    tries += 1
                    let strip = Set(left.filter { sys.isHidden(pid: $0.pid) != true }.map(\.pid)), all = Set(left.map(\.pid)), over = foreignOver
                    if !strip.isEmpty { count("back from the strip"); note("in Stage Manager's strip on the way back: \(left.map(\.id)), asked for again") }
                    await serial {
                        guard still() else { return }
                        // (Out of the strip it flies: hidden first.)
                        if !strip.isEmpty { await hide(true, strip) }
                        for p in strip where beside.contains(p) { hasWindow?(p) }
                        if strip.isEmpty || over { stand(all) }
                        stays?()
                        if strip.isEmpty || over { await hide(false, all) }
                    }
                    if !strip.isEmpty, !over, still() { comeBack(looked: true); await returning?.value }
                    restack?()
                    from = sys.now()
                } else if tries == 3, now - from > 0.35 { return }
            }
            await sys.sleep(0.016)
        }
    }
    func onSpace(here: Bool) {
        let there = here ? nil : sys.spaces(window: marginWindow)?.first.flatMap { sys.currentSpace(onDisplayOf: $0) }
        elsewhere = !quitting && there.flatMap { sys.spaceType($0) } == 0
        isHere = here
        // (Swiped away from and back in Mission Control: off the stage since, and hidden by nobody.)
        if swiped, tucked.isEmpty {
            swiped = false
            if here { tucked = beside.intersection(visible.keys.compactMap { hosts[$0]?.pid }) }
        }
        if here { swiped = false }
        if elsewhere, hides, !hidden, !swiped, tucked.isEmpty, case let its = beside.filter({ pids.contains($0) && starting[$0] == nil && sys.isHidden(pid: $0) == false }), !its.isEmpty {
            tucked = its
            Task { await serial { if elsewhere { await hide(true, its) } }; stays?() }
        } else if here { untuck() } else { stays?() }
        if here, let f = sys.frontApp(), f != own, !pids.contains(f) { holdsItsStage() }
        if here, let id = pickedAway, let h = hosts[id], visible[id] == nil, isFront(h.pid) { note("\(id): picked on another Desktop"); emit(.broughtForward(id)) }
        if here { pickedAway = nil }
        if !here { saysFull(false) }
        if !here { for h in visible.keys.compactMap({ hosts[$0] }) where h.leaves == nil && !h.inFull && inOwnFull(h) { h.inFull = true; count("left in a full screen of its own"); note("\(h.id): in a full screen of its own: left in it") } }
        // (Its film left on: macOS raises another window of its app here, over the empty place.)
        if here, !hidden, let h = visible.keys.lazy.compactMap({ self.hosts[$0] }).first(where: filmed) {
            Task {
                for wait in [0, 0.1, 0.3] {
                    await sys.sleep(wait)
                    guard filmed(h), !desktopAway, await h.ax.isFullScreen(pid: h.pid, window: h.window) == true, !desktopAway else { continue }
                    saysFull(true)
                    look()
                    if await !toBeside(), isFront(h.pid) { await keysHome() }
                }
            }
        }
        if here, !hidden { Task { await straighten() }; Task { for wait in [0.03, 0.1, 0.3] { await sys.sleep(wait); await keysToUnder() } } }
        if !here, !hidden, !quitting { topIsMain() }
    }
    // Back on Margin's Desktop: an app with a Dock icon that came in front with the Dock still up was cut to the height above
    // it as Stage Manager had it on its stage (1420×983 at the very top, 2026-12-23). In its place again.
    private func straighten() async {
        await dockAway()
        for wait in [0.05, 0.3] {
            await sys.sleep(wait)
            guard !parted, !hidden, !quitting, !held, !switching, !desktopAway else { return }
            _ = await serial { await placeAll(visible.keys.compactMap { hosts[$0] }) }
        }
    }
    private var pickedAway: HostID?
    // Another app's window over Margin's base, on its own Desktop.
    private var foreignOver: Bool {
        guard let list = sys.onScreenWindows(), let base = list.first(where: { $0.number == marginWindow })?.bounds else { return false }
        // (On this Desktop. System Settings' sheets are said to be on the screen on whichever is shown, once the person has been
        // on theirs: Margin wasn't brought back to the front as it was swiped to, macOS 27.3.)
        let here = sys.spaces(window: marginWindow)?.first
        func isThere(_ n: Int) -> Bool { here.flatMap { here in sys.spaces(window: n).map { $0.isEmpty || $0.contains(here) } } ?? true }
        return list.prefix { $0.number != marginWindow }.contains { $0.isWindow && $0.pid != own && !pids.contains($0.pid) && $0.bounds.intersects(base) && isThere($0.number) }
    }
    private func dockAway() async {
        let t0 = sys.now()
        while clear?() == false, sys.now() - t0 < 0.4 { await sys.sleep(0.004) }
    }
    // Drawn smaller than it is: on its way to Stage Manager's strip; far smaller, in it.
    private func offStage(_ h: Host, by part: Double) -> Bool {
        guard hides, staged(h.pid), !landing(), let real = sys.bounds(window: h.window), let list = sys.onScreenWindows(), let seen = list.first(where: { $0.number == h.window }) else { return false }
        // (Against Margin's own: Mission Control draws all of the Desktop small, less than half its size as it's picked there.)
        let base = list.first { $0.number == marginWindow }?.bounds.width, whole = sys.bounds(window: marginWindow)?.width
        let scale = base.flatMap { b in whole.map { $0 > 0 ? min(b / $0, 1) : 1 } } ?? 1
        return seen.bounds.width < real.width * scale * part
    }
    private func inStrip(_ h: Host) -> Bool { offStage(h, by: 0.7) }
    // Out of the strip an app flies in: hidden there first, it's back in its place at once.
    private func backInPlace(_ its: [Host], focused: HostID) async {
        let strip = Set(its.filter(inStrip).map(\.pid))
        guard !strip.isEmpty || its.contains(where: { sys.isHidden(pid: $0.pid) == true }) else { return }
        if !strip.isEmpty { await hide(true, strip) }
        mark(its, focused: focused)
        if hides { await inPlaceOf(its, focused: focused) } else { await hide(false, Set(its.map(\.pid))) }
    }
    // Another app's window in front on Margin's own Desktop: Stage Manager takes an app with a Dock icon that's shown off its
    // stage. The page was plain behind that window, and the app flew in from the strip as Margin came back (0.4 s, 2026-12-23).
    // So it's put on every stage as it goes: out of hiding there it's in its place at once, where one that's only put there
    // flies back. Until it's in front again, `ownStage`.
    private var stageWatch = 0
    private func holdsItsStage() {
        guard hides, sys.marksStages, !visible.isEmpty else { return }
        stageWatch += 1
        let mine = stageWatch, t0 = sys.now()
        func still() -> Bool { mine == stageWatch && !quitting && !hidden && !parted && sys.frontApp().map { $0 != own && !pids.contains($0) } == true && !desktopAway }
        Task {
            // (Its window can come a good while after the app is in front.)
            while case let t = sys.now() - t0, t < 300, still() {
                let its = Set(visible.keys.compactMap { hosts[$0] }.filter { !beside.contains($0.pid) && offStage($0, by: 0.99) }.map(\.pid))
                if !its.isEmpty, !held, !switching {
                    count("kept on Stage Manager's stage")
                    await serial {
                        guard still() else { return }
                        await hide(true, its)
                        beside.formUnion(its)
                        stays?()
                        await hide(false, its)
                    }
                }
                await sys.sleep(t < 2 ? 0.012 : 0.4)
            }
        }
    }
    // In front again, with the stage to itself: off the others. (Alone on every one, it slides along to the next Desktop.)
    private func ownStage(_ pid: pid_t) {
        guard beside.contains(pid), starting[pid] == nil else { return }
        Task {
            await sys.sleep(0.5)
            guard beside.contains(pid), isFront(pid), !held, !switching, !quitting, !hidden, !parted,
                  Set(visible.keys.compactMap { hosts[$0]?.pid }.filter(staged)) == [pid] else { return }
            beside.remove(pid)
            stays?()
        }
    }
    private func unmark() {
        let seen = Set(visible.keys.compactMap { hosts[$0]?.pid }), on = hides
        let still = beside.filter { pids.contains($0) && (seen.contains($0) || on && sys.isHidden(pid: $0) == false) }
        guard still != beside else { return }
        beside = still
        stays?()
    }
    private func inPlaceOf(_ now: [Host], focused: HostID) async {
        guard now.contains(where: { staged($0.pid) }), let first = now.first(where: { $0.id == focused }) ?? now.first else { return }
        let kept = Set(now.map(\.pid))
        fronted[first.pid] = sys.now()
        _ = await first.ax.inPlace(Array(kept), front: first.pid, out: toHide(than: kept))
        tidyStages()
    }
    // What's out of sight hidden for sure (one still in the strip slides in when it's picked), and off every stage then.
    private func tidyStages() {
        turn += 1
        let mine = turn
        Task {
            await sys.sleep(0.4)
            // (Not in the middle of a change: a slow app was hidden just as it came, and what was shown while a split was waited for.)
            while held, mine == turn { await sys.sleep(0.02) }
            if mine == turn, !quitting, hides, !visible.isEmpty { await hideOthers(than: Set(visible.keys.compactMap { hosts[$0]?.pid })) { mine == self.turn && !self.quitting } }
            await sys.sleep(0.1)
            if mine == turn { unmark() }
        }
    }
    private var turn = 0
    private func toHide(than kept: Set<pid_t>) -> [pid_t] {
        let shown = Set(visible.keys.compactMap { hosts[$0]?.pid })
        return Set(hosts.values.filter { opening[$0.id] == nil }.map(\.pid)).subtracting(pidsApart).filter { !kept.contains($0) && staged($0) && (shown.contains($0) || sys.isHidden(pid: $0) != true) }
    }
    // (The one that was in front last goes last: as it goes macOS makes the next one of its stage the front app, and with a page
    // shown each of a split's came over it in turn, 2026-12-24.)
    private func hideOthers(than kept: Set<pid_t>, _ still: () -> Bool = { true }) async {
        let its = Set(hosts.values.filter { !kept.contains($0.pid) && staged($0.pid) && opening[$0.id] == nil && sys.isHidden(pid: $0.pid) == false }.map(\.pid)).subtracting(pidsApart)
        let last = its.max { (frontAt[$0] ?? -10, $0) < (frontAt[$1] ?? -10, $1) }
        func hides(_ some: Set<pid_t>) async {
            hiding.formUnion(some)
            tidiedAt = sys.now()
            for pid in some { sys.hide(pid: pid) }
            let t0 = sys.now()
            while case let left = some.intersection(hiding), !left.isEmpty, sys.now() - t0 < 0.3 {
                hiding.subtract(left.filter { sys.isHidden(pid: $0) != false })
                await sys.sleep(0.008)
            }
            hiding.subtract(some)
        }
        await hides(its.filter { $0 != last })
        if let last, still(), !visible.keys.contains(where: { hosts[$0]?.pid == last }) { await hides([last]) }
    }
    // Asked to hide and not gone yet. Picked again in that moment, a split's apps were shown first and hid then, and three of
    // its four panes stayed empty (2026-12-24): they're let go first.
    private var hiding: Set<pid_t> = []
    private var tidiedAt = -10.0
    // One of those was macOS's front app still, however the page shown had the keys: as it went, macOS made another app the front
    // one, Finder with no window there, and the keys were gone from the page (at every such switch after a visit to the person's
    // Desktop, 2026-12-24); or Margin itself, with several windows of its (2026-12-25). Not the person's doing: no click and no
    // ⌘-Tab since.
    private func byTidying(_ pid: pid_t) -> Bool {
        let since = sys.now() - tidiedAt
        return since < 0.3 && !itsApps.contains(pid) && outsiders[pid] == nil && !desktopAway && sys.now() - (openedOutside[pid] ?? -10) > 2
            && visible.keys.contains { hosts[$0]?.pid == fronts.was } && sys.clicked(within: since + 0.1) == nil && !sys.commandKey(within: since + 0.1)
    }
    private func haveHid(_ its: Set<pid_t>) async {
        let t0 = sys.now()
        while !hiding.isDisjoint(with: its), sys.now() - t0 < 0.35 { await sys.sleep(0.004) }
    }
    // When Margin last asked an app to the front: in front without it, the person opened it (its Dock icon, ⌘-Tab).
    private var fronted: [pid_t: Double] = [:]
    // An app here in front by Margin's own doing, now or a moment ago, not by a click on it.
    var bringsFront: Bool {
        guard let f = sys.frontProcess() ?? sys.frontApp(), pids.contains(f), switching || sys.now() - (fronted.values.max() ?? -10) < 0.6 else { return false }
        return sys.clicked(within: 0.3).map { p in hosts.values.contains { visible[$0.id] != nil && sys.bounds(window: $0.window)?.contains(p) == true } } != true
    }
    private var frontAt: [pid_t: Double] = [:] // when each was heard to be the front app
    // The split each was last shown in: out of sight, it keeps its part's size until it's shown otherwise (made as large
    // as the page meanwhile, a split took 300 ms to come back, not 90; 2026-12-23). A page's window that's only ever a part of
    // a split keeps it for good: its page laid itself out again for the half as it came, 66 ms of the wide one seen.
    private var splits: [HostID: Set<HostID>] = [:]
    private func together(_ ids: Set<HostID>) {
        let ended = ids.compactMap { splits[$0] }.filter { $0 != ids }.reduce(into: Set()) { $0.formUnion($1) }
        func onlyPart(_ id: HostID) -> Bool { if case .safariWindow(_, let role)? = hosts[id]?.target { role.isPart } else { false } }
        for id in ended { splits[id] = nil; if !ids.contains(id), !onlyPart(id) { hosts[id]?.rect = nil } }
        if ids.count > 1 { for id in ids { splits[id] = ids } }
        if !ended.isEmpty { placeParked() }
    }
    private func say(several: Bool = false) {
        if visible.count > 1 { hostedWindows?(shownList()) } else if several { hostedWindows?([]) }
        hostedWindow?(shownWindow)
        CATransaction.flush() // (the new holes with the base's new place, never after the look: a frame of the old ones)
        look()
    }
    private var unders: Set<Int> = [] // as last told
    private func shownList() -> [HostShownWindow] {
        unders = Set(pairs(visible.keys.compactMap { hosts[$0] }).map(\.low))
        if !unders.isEmpty { sys.hearsCommand { [weak self] in self?.command($0) } }
        return visible.sorted { $0.value.z < $1.value.z }.compactMap { id, v in
            guard let h = hosts[id] else { return nil }
            return HostShownWindow(window: h.window, rect: v.rect ?? placement.page, role: v.role, z: v.z, focused: id == shown, frame: sys.bounds(window: h.window) ?? v.rect ?? placement.page, under: unders.contains(h.window))
        }
    }
    // Nothing of it shown any more: each stays where it is, under Margin's base.
    private func leave() {
        guard shown != nil || !visible.isEmpty else { return }
        let was = visible.keys.sorted { $0.raw < $1.raw }
        remember()
        visible = [:]
        shown = nil
        changedAt = sys.now()
        for id in was { hosts[id]?.phase = .parked; emit(.parked(id)) }
        if was.count > 1 { hostedWindows?([]) }
        hostedWindow?(nil)
        expects?([])
        look()
        // (Nothing shown: the keys are Margin's, never an app's that's out of sight; an app opening takes them once it's in.)
        Task {
            await sys.sleep(0.3)
            if !switching { await keysSeen() }
            if shown == nil, !quitting, hides, !sys.marksStages { await hideOthers(than: []) }
            // (One that failed or was given up for a page of Margin's own took none.)
            var idle = 0
            while shown == nil, !quitting, idle < 2 { await sys.sleep(0.1); idle = switching ? 0 : idle + 1 }
            await keysSeen()
            if shown == nil, !quitting, !hidden, hides { await hideOthers(than: []); await sys.sleep(0.1); unmark() }
        }
    }

    // ---- what the session asks ----

    // A page's new tab, its window in the page's place already as its browser made it: its open takes it over where it is, with no
    // loader between the two, and it's no other window of its browser's to step aside for.
    private(set) var inPlace: (id: HostID, pid: pid_t?, n: Int, opens: Bool)?
    private var comings = 0
    // (Till that open is over, however it ends, or for two seconds with none: left on, its browser's own windows over a page were
    // never seen again.)
    func comesOver(_ id: HostID) {
        comings += 1
        let n = comings
        inPlace = (id, shown.flatMap { hosts[$0]?.pid }, n, false)
        Task { await sys.sleep(2); if inPlace?.n == n, inPlace?.opens == false { inPlace = nil } }
    }

    // (Before anything is shown.)
    func aimed(_ p: HostPlacement, _ window: Int) { (placement, marginWindow) = (p, window) }

    func open(app target: HostTarget, in p: HostPlacement, marginWindow w: Int, marginSpace: UInt64, asksFirst: Bool = false, takeOutside: Bool = false,
              wanted: (@MainActor () -> Bool)? = nil) async -> HostResult {
        let id = target.id, t0 = sys.now(), from = inFront, held = holds
        if inPlace?.id == id { inPlace?.opens = true }
        let coming = inPlace?.id == id ? inPlace?.n : nil
        defer {
            unveil()
            if let coming, inPlace?.n == coming { inPlace = nil }
        }
        guard !quitting else { return .failed(.superseded, "Margin is quitting") }
        await closesVeil(besides: [target.id])
        await seesBare([id])
        (placement, marginWindow) = (p, w)
        // (A web page's window still with Safari's toolbar is made ready as one that's not there yet.)
        // (Or one there already over the page before, in its place: a page's new tab. That page stays under it till it's shown.)
        let new = live(id)?.bare != true, over = new && coming != nil, first = new && !over
        func go() -> Opening { ready(target, rect: nil, takeOutside: takeOutside && !asksFirst) }
        if first { loading?(id) }
        // (Started before the loader is on the screen: its window can't be there sooner.)
        let opens = go()
        if first, shown != nil { await coverDrawn?(); await drawn(); leave() }
        if first { await letGoLoading(held) }
        defer { if first { loading?(nil) } }
        guard let outcome = await outcome(opens, wanted: wanted, again: go) else {
            count("given up for another pick")
            note("\(id): another item was picked while it opened: it goes on by itself")
            return .failed(.superseded, "another item was picked")
        }
        switch outcome {
        case .failed(let step, let why):
            if step != .superseded { await keysSeen() }
            return step == .superseded ? .failed(step, why) : fail(id, step, why)
        case .ready(let h):
            if new { await makeBare([h]) }
            var bad = await shownInTurn([Item(host: h, rect: nil, role: .main, z: 0)], focused: id, covered: first, from: from, wanted: wanted)
            if bad?.step == .place, goesOut.contains(h.pid), let leaves = h.leaves {
                await leaves.value
                bad = await shownInTurn([Item(host: h, rect: nil, role: .main, z: 0)], focused: id, covered: first, from: from, wanted: wanted)
            }
            if let bad {
                if bad.step != .superseded { await keysSeen() }
                return bad.step == .superseded ? .failed(bad.step, bad.why) : fail(id, bad.step, bad.why)
            }
            emit(.revealed(id))
            emit(.shown(id, ms: ms(t0)))
            count(new ? "shown first" : "switched")
            if new { opened?() }
            note("\(id): \(first ? "shown, its first open" : "switched to"): \(ms(t0)) ms")
            return .shown(id, placed: placedAll)
        }
    }

    // A page a page of its opened behind itself (⌘ or the middle button on a link): its window made and put in its place out of
    // sight, what's shown and its keys as they were.
    func openBehind(_ target: HostTarget, in p: HostPlacement, marginWindow w: Int) async -> (HostID?, why: String) {
        guard !quitting else { return (nil, "Margin is quitting") }
        if marginWindow == 0 { (placement, marginWindow) = (p, w) }
        let o = ready(target, rect: nil, takeOutside: false, ahead: true)
        while o.outcome == nil { await sys.sleep(0.02) }
        switch o.outcome {
        case .ready(let h): return (h.id, "")
        case .failed(_, let why): return (nil, why)
        case nil: return (nil, "")
        }
    }

    func setLayout(main: HostTarget, mainRect: CGRect? = nil, extras: [HostExtra], focused: HostID? = nil, in p: HostPlacement, marginWindow w: Int, marginSpace: UInt64,
                   wanted: (@MainActor () -> Bool)? = nil) async -> [HostID: HostResult] {
        let t0 = sys.now(), from = inFront, held = holds
        let asked = [(main, mainRect, HostRole.main)] + extras.map { ($0.target, Optional($0.rect), $0.role) }
        defer { unveil() }
        // (An arrow's press in a pane without the keys: laid out with those, its order and all, behind the same hold. Let go as
        // that began, each app was seen on its way to its place, 0.2 s, 2026-12-24. One to be opened has its loader seen.)
        let moved = relaying ?? (asked.allSatisfy { visible[$0.0.id] != nil } ? joinHold() : nil)
        relaying = nil
        defer { if let moved { Task { await releasePick(moved) } } }
        await closesVeil(besides: asked.map(\.0.id))
        await seesBare(asked.map(\.0.id))
        guard !quitting else { return Dictionary(asked.map { ($0.0.id, HostResult.failed(.superseded, "Margin is quitting")) }, uniquingKeysWith: { a, _ in a }) }
        (placement, marginWindow) = (p, w)
        let missing = asked.filter { live($0.0.id)?.bare != true }.map(\.0), first = missing.first?.id
        if let first { loading?(first) }
        // (An app the person has open is taken in: there's no card in a pane to ask on, decisions/2026-12-07-outside-apps.md. Not
        // taken, its split came up without it after each start, its box's Try Again as well, 2026-12-24.)
        let opens = asked.map { ready($0.0, rect: $0.1, takeOutside: true) }
        // (Each waited for from now on: with its turn after a slow app's, a page was given up as one nobody waits for.)
        for o in opens { o.picks += 1; o.wanted = wanted }
        defer { for o in opens { o.picks -= 1 } }
        if first != nil, shown != nil {
            await coverDrawn?()
            await drawn() // (each pane's own loader)
            // (A page of Safari's moves as its toolbars are made again for a new window: covered with the rest.)
            let moves = missing.contains { if case .safariWindow = $0 { true } else { false } }
            let staying = asked.filter { a in visible[a.0.id] != nil && !missing.contains(a.0) && !(moves && hosts[a.0.id]?.isSafari == true) }
            if staying.isEmpty { leave() } else { await serial { await stay(staying.map { ($0.0.id, $0.1, $0.2) }) } }
        }
        if first != nil { await letGoLoading(held) }
        defer { if first != nil { loading?(nil) } }
        let early = await showsReady(asked, opens, focused: focused, from: from, since: t0, wanted: wanted)
        var out: [HostID: HostResult] = [:], items: [Item] = []
        for (z, a) in asked.enumerated() {
            guard let o = await outcome(opens[z], wanted: wanted, again: { ready(a.0, rect: a.1, takeOutside: true) }) else {
                return Dictionary(asked.map { ($0.0.id, HostResult.failed(.superseded, "another item was picked")) }, uniquingKeysWith: { a, _ in a })
            }
            switch o {
            case .failed(let step, let why): out[a.0.id] = fail(a.0.id, step, why)
            case .ready(let h): items.append(Item(host: h, rect: a.1, role: a.2, z: z))
            }
        }
        guard !items.isEmpty else { await keysSeen(); return out }
        // (A pane the person went to meanwhile keeps them.)
        let mine = early != nil && shown != nil && shown != early ? shown : focused, keys = items.contains { $0.host.id == mine } ? mine! : items[0].host.id
        if first != nil { await makeBare(items.map(\.host)) }
        var bad = await shownInTurn(items, focused: keys, covered: first != nil, from: from, wanted: wanted)
        // (One whose app doesn't answer: the rest all the same, each in its own part, and that one's box says so, as for one that
        // didn't open.)
        if let b = bad, b.step == .place, case let rest = items.filter({ !absent.contains($0.host.id) }), !rest.isEmpty, rest.count < items.count {
            for i in items where absent.contains(i.host.id) { out[i.host.id] = fail(i.host.id, b.step, b.why) }
            items = rest
            bad = await shownInTurn(rest, focused: rest.contains { $0.host.id == keys } ? keys : rest[0].host.id, covered: first != nil, from: from, wanted: wanted)
        }
        for i in items { out[i.host.id] = bad.map { .failed($0.step, $0.why) } ?? .shown(i.host.id, placed: placedAll) }
        if let bad, bad.step != .superseded { await keysSeen() }
        if bad == nil {
            for i in items { emit(.shown(i.host.id, ms: ms(t0))) }
            count("laid out")
            if first != nil { opened?() }
            note("\(items.count) laid out: \(ms(t0)) ms")
        }
        return out
    }

    // A split with a slow one: the others in their panes meanwhile, each to be used, a loader where it's still to come. (All of
    // them waited behind theirs for it, up to 12 s.) Not at once: those that come together are seen together. Which of them
    // was given the keys; nil: none was shown.
    private func showsReady(_ asked: [(HostTarget, CGRect?, HostRole)], _ opens: [Opening], focused: HostID?, from: pid_t?, since t0: Double, wanted: (@MainActor () -> Bool)?) async -> HostID? {
        guard asked.count > 1 else { return nil }
        func waits() -> Bool { !quitting && wanted?() != false && opens.contains { $0.outcome == nil } }
        var keys: HostID?
        while waits() {
            await sys.sleep(0.02)
            guard waits(), sys.now() - t0 > options.togetherWait else { continue }
            let its = zip(asked, opens).enumerated().compactMap { z, a -> Item? in
                guard case .ready(let h)? = a.1.outcome, live(h.id) != nil else { return nil }
                return Item(host: h, rect: a.0.1, role: a.0.2, z: z)
            }
            guard its.contains(where: { visible[$0.host.id] == nil }) else { continue }
            let to = [keys == nil ? focused : shown, shown, its[0].host.id].compactMap { $0 }.first { id in its.contains { $0.host.id == id } } ?? its[0].host.id
            await makeBare(its.map(\.host))
            guard await shownInTurn(its, focused: to, covered: true, from: from, wanted: wanted) == nil else { return keys }
            keys = to
            count("a split's ready ones first")
            note("\(its.count) of \(asked.count) shown, the rest still on their way: \(ms(t0)) ms")
        }
        return keys
    }

    func show(_ id: HostID) async -> HostResult {
        guard let h = live(id) else { return .failed(.window, "not hosted") }
        if let bad = await shownInTurn([Item(host: h, rect: nil, role: .main, z: 0)], focused: id, covered: false, from: inFront, wanted: nil) { return .failed(bad.step, bad.why) }
        return .shown(id, placed: placedAll)
    }
    // One change at a time; and Safari's toolbars are never made again while a page of its comes into view.
    private func shownInTurn(_ items: [Item], focused: HostID, covered: Bool, from: pid_t?, wanted: (@MainActor () -> Bool)?) async -> (step: HostStep, why: String)? {
        defer { look() }
        // (Margin hidden meanwhile: with it, once it's shown again.)
        await untilShown { wanted?() != false }
        guard let run = safari, items.contains(where: { $0.host.pid == run.app.pid }) else { return await serial { await present(items, focused: focused, covered: covered, from: from, wanted: wanted) } }
        return await run.presses.take { await serial { await present(items, focused: focused, covered: covered, from: from, wanted: wanted) } }
    }
    // Margin hidden: waited out, woken as it's shown again. (Looked at 20 times a second, a pick under way as it was hidden kept
    // the processor awake for as long as it stayed so.)
    private var sleepers: [CheckedContinuation<Void, Never>] = []
    func untilShown(_ still: () -> Bool) async { while hidden, !quitting, still() { await withCheckedContinuation { sleepers.append($0) } } }
    private func wakeSleepers() { let all = sleepers; sleepers = []; for s in all { s.resume() } }
    private var inFront: pid_t? { sys.frontProcess() ?? sys.frontApp() }
    // The person went to another app since a pick (`from`: the front one then): neither Margin's nor one it holds.
    // (Under the veil it's macOS that puts another in front, as a full screen goes; the person's own ⌘-Tab apart.)
    private func left(since from: pid_t?) -> Bool {
        if veiled != nil, !sys.commandKey(within: sys.now() - veiledAt) { return false }
        return inFront.map { $0 != from && $0 != own && !pids.contains($0) } ?? false
    }
    // Nothing came of an open: the keys never with an app that's out of sight by now.
    private func keysSeen() async { if shown == nil, !hidden, !quitting, let f = inFront, pids.contains(f) { await keysHome() } }
    // A split opening beside what's seen: that one goes to its own part at once and stays, the others' loaders beside it
    // until they're here (the page keeps its hole within its own pane: core page/cover.rs `stays`).
    private func stay(_ items: [(id: HostID, rect: CGRect?, role: HostRole)]) async {
        changedAt = sys.now()
        remember(besides: Set(items.map(\.id)))
        for id in Array(visible.keys) where !items.contains(where: { $0.id == id }) {
            visible[id] = nil
            hosts[id]?.phase = .parked
            emit(.parked(id))
        }
        for i in items where visible[i.id] != nil {
            visible[i.id] = HostVisible(rect: i.rect, role: i.role, z: visible[i.id]?.z ?? 0)
            hosts[i.id]?.rect = i.rect
        }
        if shown.map({ visible[$0] == nil }) ?? true { shown = visible.max { $0.value.z < $1.value.z }?.key }
        _ = await placeAll(visible.keys.compactMap { hosts[$0] })
    }

    func parkShown(why: String) async {
        await serial {
            guard shown != nil else { return }
            note("nothing shown: \(why)")
            let front = sys.frontApp()
            let keys = visible.keys.contains { hosts[$0]?.pid == front }
            leave()
            if keys { await keysHome() }
        }
    }
    // Margin the front app again (before the front one goes: macOS would pick another app).
    func keysHome() async { guard !hidden else { return }; _ = await sys.accessibility().frontmost(pid: own) { true } }

    private var pressedOwn: (host: HostID?, at: Double) = (nil, -10)
    @discardableResult func focus(_ id: HostID) async -> Bool { await focus(id, fronted: false) }
    @discardableResult func focus(_ id: HostID, fronted: Bool) async -> Bool {
        strays.tries = 0
        guard visible[id] != nil, let h = hosts[id] else { return false }
        // (A window of its own pressed: in front by that, its page not over it.)
        let own = pressedOwn.host == id && sys.now() - pressedOwn.at < 0.5
        if !fronted && !own || filmed(h) { guard await serial({ await bring(h, goes: true) }) else { return false } }
        guard visible[id] != nil else { return false }
        shown = id
        say()
        return true
    }
    // Margin the active app again after another: the windows shown over what was in front, the focused one last.
    // (`front`: an app of a split in front again by itself, its window with it: the others.)
    func raiseShown(besides front: Int? = nil, anyway: Bool = false) {
        guard !quitting, !hidden, !isLeft, lent?.opens != true, !switching || anyway else { return } // (a switch under way raises its own)
        if front == nil, backToTurned() { return }
        let its = visible.keys.compactMap { hosts[$0] }.filter { !filmed($0) }, pairs = pairs(its), over = ownOver()
        // (Some of them under others, one of these the front app: raised one by one they'd go under that one's.)
        if !pairs.isEmpty, let f = sys.frontApp(), f != own, let h = its.first(where: { $0.id == shown && $0.pid == f }) ?? its.first(where: { $0.pid == f }) {
            returning = Task {
                _ = await serial { Set(visible.keys) == Set(its.map(\.id)) ? await pile(its, pairs, focused: h, wanted: nil) : true }
                await raiseOwn(over)
            }
            return
        }
        let order = stacked(its, pairs, focused: shown).reversed().filter { $0.window != front }
        returning = Task {
            for h in order {
                // (In turn, but no longer than one that answers takes: a split's half that hung held the other's for a second.)
                var done = false
                Task { _ = await h.ax.raise(pid: h.pid, window: h.window) { true }; done = true }
                let t0 = sys.now()
                while !done, sys.now() - t0 < 0.15 { await sys.sleep(0.002) }
            }
            await raiseOwn(over)
        }
    }
    private(set) var returning: Task<Void, Never>?
    // Margin the active app again after another, its Dock icon clicked: all that's shown in front with its keys. With a window
    // of the app's own over it (a dialog, a page's popup), or two pages of one app, every window the app has at once, in the
    // order they have: raised one by one, the popup was gone behind its page for two frames (2026-12-23).
    func comeBack() { comeBack(looked: false) }
    private func comeBack(looked: Bool) {
        guard !quitting, !hidden, !isLeft, !switching, let id = shown, let h = hosts[id], !backToTurned() else { return }
        // (In a full screen of its own: Margin's Desktop. Raised, it went back to its film, 2026-12-26.)
        if visible.keys.contains(where: { hosts[$0].map(filmed) == true }) {
            raiseShown()
            // (macOS goes there by itself, most times.)
            guard desktopAway else { return }
            Task {
                let t0 = sys.now()
                while desktopAway, !elsewhere, sys.now() - t0 < 0.9 { await sys.sleep(0.05) }
                if desktopAway, isFront(self.own), atFilm, !hidden, !quitting { comesHomeWith?() }
            }
            return
        }
        // (Not in view: hidden just now by its own menu, and Margin in front only for that. Its own word comes first, `hid`.)
        if !looked, sys.orderedIn(window: h.window) == false { Task { await sys.sleep(0.05); comeBack(looked: true) }; return }
        // (There already: a click on the Dock's icon says so twice, as Margin becomes active and up to 0.3 s after.)
        // (Not with one of them hidden or in the strip still: the other half of a split as a swipe began, `swipeBegan`.)
        let whole = !hides || !visible.keys.compactMap({ hosts[$0] }).contains { staged($0.pid) && (sys.isHidden(pid: $0.pid) == true || inStrip($0)) }
        if whole, let f = visible.keys.compactMap({ hosts[$0]?.pid }).first(where: isFront), !covered() { Task { await sys.sleep(0.03); await rekey(f); await keysToUnder(); look() }; return }
        let items = visible.compactMap { k, v in hosts[k].map { Item(host: $0, rect: nil, role: .main, z: v.z) } }
        let one = Set(items.map(\.host.pid)).count == 1
        var own = ownOver()
        returning = Task {
            if hides, items.contains(where: { staged($0.host.pid) }) { await dockAway() } // (else cut: `straighten`)
            _ = await serial {
                guard shown == id, Set(visible.keys) == Set(items.map(\.host.id)) else { return true }
                await backInPlace(items.map(\.host), focused: id)
                if one && items.count > 1 || own.contains(where: { $0.pid == h.pid }), pairs(items.map(\.host)).isEmpty, sys.allFront(pid: h.pid) {
                    let t0 = sys.now(), its = Set(items.filter { $0.host.pid == h.pid }.map(\.host.window))
                    while sys.now() - t0 < 0.15 {
                        // (The other half of a split then goes right under the app's front one.)
                        if isFront(h.pid), !covered(its) {
                            own = own.filter { $0.pid != h.pid } + own.filter { $0.pid == h.pid }.suffix(1)
                            for o in items where o.host.pid != h.pid { _ = await o.host.ax.raise(pid: o.host.pid, window: o.host.window) { true } }
                            return true
                        }
                        await sys.sleep(0.004)
                    }
                }
                // (An app that hung meanwhile: not past a pick that waits.)
                return items.count > 1 ? await bring(items, focused: id, wanted: { !self.changes.waits }) : await bring(h, wanted: { !self.changes.waits })
            }
            await raiseOwn(own)
            look()
        }
    }
    // A press in a pane that lies under another, not passed on yet (PaneClickTap `comesUp`): with another app's window over them
    // all of it is brought up first, that pane's keys the last of it, the screen held still for it: the app on top is in front for
    // 0.12 s, and through that one's window, if it's see-through as Warp's, the rest of the one under it was seen for a frame.
    func comesUp(for window: Int) async {
        guard visible.count > 1, !quitting, !hidden, !switching, !desktopAway, let h = visible.keys.compactMap({ hosts[$0] }).first(where: { $0.window == window }), covered() else { return }
        count("a split up before a press in it")
        let over = ownOver(), token = hold(), since = heldAt
        if let token { Task { await sys.sleep(max(0, since + 0.4 - sys.now())); if heldAt == since { letGo(token) } } }
        _ = await serial { visible[h.id] != nil && covered() ? await bring(h, wanted: { !self.changes.waits }) : true }
        await raiseOwn(over)
        if let token { Task { await letGo(drawn: token) } } // (the press doesn't wait for that)
    }
    // What the apps shown have of their own over what's shown of them, the front one last.
    func ownOver() -> [ServerWindow] {
        let its = seconds.union(popupsShown), shown = Set(visible.keys.compactMap { hosts[$0]?.window })
        guard !its.isEmpty, let list = sys.onScreenWindows() else { return [] }
        let base = list.first { $0.number == marginWindow }?.bounds ?? .infinite // (one wholly on another display is over nothing here)
        var under = Set<pid_t>(), over: [ServerWindow] = []
        for w in list { if shown.contains(w.number) { under.insert(w.pid) } else if its.contains(w.number), !under.contains(w.pid), w.bounds.intersects(base) { over.append(w) } }
        return over.filter { under.contains($0.pid) }.reversed()
    }
    private func raiseOwn(_ list: [ServerWindow]) async {
        for w in list { if let ax = hosts.values.first(where: { $0.pid == w.pid })?.ax { await raise(w.pid, w.number, ax) } }
    }
    // The pages' own windows of what's shown, the front one last, once one of them is behind its page.
    private func popupsBehind() -> [Int] {
        let its = popupsShown
        guard !its.isEmpty, let list = sys.onScreenWindows()?.map(\.number) else { return [] }
        let page = list.firstIndex { n in visible.keys.contains { hosts[$0]?.window == n && hosts[$0]?.isSafari == true } } ?? list.endIndex
        return list[page...].contains(where: its.contains) ? list.filter(its.contains).reversed() : []
    }
    func activateShown(at point: CGPoint? = nil) async {
        guard !quitting, !hidden, let id = shown, let h = hosts[id], !left(since: nil) else { return } // (another app in front by now: it keeps the keys)
        // (At its film: a press on its empty place goes there.)
        if filmed(h) {
            if let point, (visible[id]?.rect ?? placement.page).contains(point) {
                _ = await serial { visible[id] != nil ? await bring(h, goes: true) : true }
            } else { _ = await toBeside() }
            return
        }
        if let point, sys.bounds(window: h.window)?.contains(point) == true || ownAt(point) != nil { return } // (the press itself does it)
        if backToTurned() { return }
        let over = ownOver() // (a window of its own over it: that one has the keys)
        _ = await serial {
            guard shown == id else { return true }
            await backInPlace(visible.keys.compactMap { hosts[$0] }, focused: id)
            return await bring(h, wanted: { !self.changes.waits })
        }
        await raiseOwn(over)
    }

    // ⌘` is macOS's own: from the window in front to the next one of its app here, and past the last to Margin's empty one
    // behind them (MarginWindowController `stops`). From there on to the first again: the one furthest back, as they lay
    // before the press (`from`, the front one first).
    func turnOn(from: [Int]) {
        guard !quitting, let id = shown, let h = hosts[id] else { return }
        // (One that got under Margin's base too, as its page came back alone over another app. Of Safari's, only what's shown
        // here: the rest are other pages, or the person's.)
        let pages = Set(visible.keys.compactMap { hosts[$0] }.filter { $0.pid == h.pid }.map(\.window)), away = Set(heldWindows)
        let its = pages.union(h.isSafari ? popupsShown : Set((sys.onScreenWindows() ?? []).filter { $0.pid == h.pid && $0.isWindow && !away.contains($0.number) }.map(\.number)))
        guard let next = from.last(where: its.contains) else { return raiseShown() }
        turned = (next, h.pid, sys.now())
        count("turned on to the first window")
        toTurned(h.ax)
    }
    // (Asked again until it's so: Margin's own activation can land after it, the keys Margin's then.)
    private func toTurned(_ ax: HostAX) {
        let (n, pid, at) = turned
        Task {
            for _ in 0..<5 {
                guard turned.window == n, turned.at == at, !quitting, !hidden else { return }
                if isFront(pid), sys.onScreenWindows()?.first(where: \.isWindow)?.number == n, await ax.focusedWindow(pid: pid) == n { break }
                _ = sys.becomesFront(pid: pid, window: n)
                await raise(pid, n, ax)
                await sys.sleep(0.03)
            }
            look()
        }
    }
    // A split's windows that lie over one another: the one that has to be on top is put back there each time, so it's the first
    // of macOS's order whichever has the keys, and ⌘` in the one after it came to that one itself, press after press (three
    // apps, 2026-12-25). Then it's on from there to the furthest back that hasn't had its turn, and after all of them to the
    // next Margin window, else to the first again.
    private var round: [Int] = [], roundOf = 0, selfTurnAt = -10.0 // those ⌘` went from since the keys last came to one another way
    private func turnsOnItself(_ list: [ServerWindow], _ pairs: [Pair]) -> Bool {
        guard let id = shown, let h = hosts[id], !held, isFront(h.pid), sys.now() - max(fronts.at, changedAt, shownAt, selfTurnAt) > 0.3, !sys.buttonsDown,
              sys.commandKey(within: 0.5), !visible.values.contains(where: { $0.role == .card }),
              pairs.contains(where: { $0.low == h.window && !Self.lie([$0], list.map(\.number)) }),
              list.first(where: { $0.isWindow && $0.pid != own })?.number == h.window else { return false }
        selfTurnAt = sys.now()
        count("turned to the pane that had the keys")
        let its = visible.keys.compactMap { hosts[$0] }
        if let next = list.reversed().lazy.compactMap({ w in its.first { $0.window == w.number } }).first(where: { $0 !== h && !self.round.contains($0.window) }) {
            turnTo(next)
        } else {
            let first = round.first
            round = []
            if turnsOut?() == true { keysAgree() } else if let next = its.first(where: { $0.window == first && $0 !== h }) ?? its.first(where: { $0 !== h }) { turnTo(next) }
        }
        return true
    }
    // (Nothing says that it did: looked at while ⌘ is held, and a moment after.)
    private var commandWatch: Task<Void, Never>?
    private func command(_ down: Bool) {
        commandWatch?.cancel()
        guard !unders.isEmpty, !desktopAway, !hidden, !quitting else { return }
        commandWatch = Task {
            for i in 0..<(down ? 400 : 4) {
                await sys.sleep(0.05)
                guard !Task.isCancelled, !unders.isEmpty, !quitting else { return }
                if let h = shown.flatMap({ hosts[$0] }), unders.contains(h.window), sys.order().first(where: { n in visible.keys.contains { hosts[$0]?.window == n } }) == h.window { look() }
                if down, i > 10, !sys.commandKey(within: 0) { return }
            }
        }
    }
    // macOS turned to one that had its turn: on to one that hasn't, after all of them to the next Margin window. False: that
    // one it is (the one the round began with, and there's no other Margin window).
    private func turnsPast(_ h: Host) -> Bool {
        guard round.contains(h.window) else { return false }
        if let next = visible.keys.compactMap({ hosts[$0] }).first(where: { $0.id != shown && !self.round.contains($0.window) }) { turnTo(next); return true }
        let first = visible.keys.first { hosts[$0]?.window == round.first }
        round = []
        if turnsOut?() == true { keysAgree(); return true }
        guard let first, first != h.id, first != shown, let next = hosts[first] else { return false }
        turnTo(next)
        return true
    }
    // (macOS's own turn can land after it: the keys were that one's again, another pane drawn as the one in use.)
    private func turnTo(_ h: Host) {
        turnsTo?(h.id)
        Task {
            for wait in [0.12, 0.12, 0.16] {
                await sys.sleep(wait)
                guard !quitting, !hidden, !held, !desktopAway, !sys.buttonsDown, visible[h.id] != nil, shown == h.id else { return }
                if !isFront(h.pid), visible.keys.contains(where: { hosts[$0].map { isFront($0.pid) } == true }) {
                    count("turned to again")
                    fronted[h.pid] = sys.now()
                    _ = keysOnly(h.pid, h.window)
                }
            }
        }
    }
    // The next Margin window shows the same split, or one with that app in it: macOS's own turn landed after what's in use
    // there was in front, that pane without the keys and ⌘` coming to the same one from then on (2026-12-25).
    private var agreeing: Task<Void, Never>?
    private func keysAgree() {
        agreeing?.cancel()
        agreeing = Task {
            for _ in 0..<8 {
                await sys.sleep(0.12)
                guard !Task.isCancelled, !quitting, !hidden, !desktopAway, !sys.buttonsDown else { return }
                guard !held, !switching, let h = shown.flatMap({ hosts[$0] }), !isFront(h.pid), visible.keys.contains(where: { hosts[$0].map { isFront($0.pid) } == true }) else { continue }
                count("the pane in use given its keys")
                fronted[h.pid] = sys.now()
                if isUnder(h.window) { _ = keysOnly(h.pid, h.window) } else { _ = await serial { visible[h.id] != nil ? await bring(h, wanted: { !self.changes.waits }) : true } }
            }
        }
    }
    // Just turned on to: that window in front again, whatever else was to be. False: none was.
    private func backToTurned() -> Bool {
        guard sys.now() - turned.at < 0.5, let ax = hosts.values.first(where: { $0.pid == turned.pid })?.ax else { return false }
        toTurned(ax)
        return true
    }
    // The keys gone from one page to the other beside it, or to a window of its own, nothing pressed (⌘`): its pane the
    // focused one.
    private func keysWent(to n: Int, of pid: pid_t) {
        guard visible.count > 1, !held else { return }
        Task {
            await sys.sleep(0.03)
            guard !held, lent?.opens != true, lent?.remaking == nil, !quitting, let h = pane(of: n, pid), h.id != shown, sys.now() - h.madeAt > 0.5, sys.now() - changedAt > 0.3, isFront(pid),
                  isUnder(n) || sys.onScreenWindows()?.first(where: { $0.isWindow && $0.pid != own })?.number == n,
                  await h.ax.focusedWindow(pid: pid) == n, !sys.buttonsDown else { return }
            // (Never the page over the preview's card that's up over it: the card again.)
            if visible[h.id]?.role != .card, let id = visible.first(where: { $0.value.role == .card })?.key, let card = hosts[id], card.pid == pid {
                count("a card in front again")
                shown = id
                _ = await serial { visible[id] != nil ? await bring(card) : true }
                return look()
            }
            if turnsPast(h) { return }
            count("a pane focused by its window's keys")
            onTurn?(h.id)
        }
    }
    // The pane a window is of: its page, or one of its app's own (a dialog, its settings, a page's popup).
    private func pane(of n: Int, _ pid: pid_t) -> Host? {
        let its = visible.keys.compactMap { hosts[$0] }.filter { $0.pid == pid }
        if let h = its.first(where: { $0.window == n }) ?? popupPage(n).flatMap({ hosts[$0] }) { return h }
        return its.count == 1 && seconds.contains(n) ? its[0] : nil
    }

    func pageRectChanged(_ p: HostPlacement) async -> Bool { await pageRectChanged(p, rects: [:]) }
    func pageRectChanged(_ p: HostPlacement, rects: [HostID: CGRect]) async -> Bool {
        let held = relaying
        relaying = nil
        defer { if let held { Task { await releasePick(held) } } }
        take(p, rects)
        defer { placeParked() }
        tells()
        guard shown != nil else { return true }
        return await serial {
            await arrive()
            // (An arrow pressed in a pane without the keys: that pane is asked for a moment later, and gets them and its order in
            // one. Each by itself was twice the time, longer than the screen is held still, 2026-12-24.)
            let more = held != nil && visible.count > 1
            if !more { await piled() } // (before it's that small, and after, for one that wasn't known to go no smaller)
            let all = await placeAll(visible.keys.compactMap { hosts[$0] })
            if more { for _ in 0..<10 where askedFor().isEmpty { await sys.sleep(0.004) } }
            if !more || askedFor().isEmpty { await piled(asPlaced: true) }
            if visible.count > 1 { hostedWindows?(shownList()) }
            return all
        }
    }
    private func take(_ p: HostPlacement, _ rects: [HostID: CGRect]) {
        placement = p
        for (id, rect) in rects where visible[id] != nil { visible[id]?.rect = rect; hosts[id]?.rect = rect }
    }
    // The apps under Margin's base, set to the page's new size once it has held a moment: a switch then moves nothing.
    private var parking: Task<Void, Never>?
    private func placeParked() {
        parking?.cancel()
        parking = Task {
            await sys.sleep(0.5)
            for h in hosts.values where h.phase == .parked && !Task.isCancelled && !following { await place(h) }
        }
    }

    // ---- the sidebar or a divider dragged: each window follows, one write at a time, the newest next ----
    private(set) var following = false
    @discardableResult func dragging(_ on: Bool) -> Bool {
        following = on && shown != nil
        if on { lately = [:] }
        if following, visible.count > 1 { Task { await pileAhead() } }
        return following
    }
    // As a drag begins: each under what's right of it and below it, whether it reaches there yet or not. An app's least size
    // isn't known before it's met, and then the mouse button is down: nothing is raised (`mendsLater`), so the rest of the
    // window lay over the pane below it till the divider was let go (2026-12-24).
    private func pileAhead() async {
        await serial {
            let its = visible.keys.compactMap { hosts[$0] }.filter { !$0.card }, all = its.map { ($0, $0.rect ?? placement.page) }
            guard following, its.count > 1, its.count == visible.count, sys.frontsAtOnce, let f = sys.frontApp(),
                  let last = its.first(where: { $0.id == shown && $0.pid == f }) ?? its.first(where: { $0.pid == f }) else { return }
            let pairs = all.flatMap { a, at in all.filter { b, to in b !== a && to.maxX > at.minX + Self.crop + 2 && to.maxY > at.minY + Self.crop + 2 }.map { (low: a.window, high: $0.0.window) } }
            guard !Self.lie(pairs, order()) else { return }
            _ = await pile(its, pairs, focused: last, wanted: nil)
        }
    }
    // A drag just over: the last steps come as late as all the others did, then each window is where it belongs. (The rest of
    // the way in one step, an app's buttons were bare for two frames, 2026-12-23.)
    private func arrive() async {
        let t0 = sys.now()
        while !following, sys.now() - t0 < 2 * Self.onScreen, lately.values.contains(where: { $0.contains { sys.now() - $0.until < Self.onScreen } }) {
            writeAll()
            await sys.sleep(0.008)
        }
        if !following { lately = [:] }
    }
    var shownFillsPage: Bool { visible.count == 1 && shown.flatMap { hosts[$0] }.map { $0.resizable && !$0.small } == true }
    func follow(_ p: HostPlacement) { follow(p, rects: [:]) }
    func follow(_ p: HostPlacement, rects: [HostID: CGRect]) {
        let t = sys.now(), were = visible.keys.compactMap { id in hosts[id].map { (id, $0.rect ?? placement.page) } }
        take(p, rects)
        if following {
            if visible.count > 1 { hostedWindows?(shownList()) } // (each pane's hole where the pane is now)
            for (id, was) in were where was != hosts[id]?.rect ?? placement.page { lately[id] = (lately[id] ?? []).filter { t - $0.until < Self.onScreen } + [(t, was)] }
        }
        writeAll()
        // (To where the page area is now, once that's on the screen too: the drag may rest here.)
        settling?.cancel()
        settling = Task {
            await sys.sleep(Self.onScreen + 0.003)
            guard !Task.isCancelled, following else { return }
            writeAll()
        }
    }
    private var settling: Task<Void, Never>?
    private func writeAll() {
        let its = visible.keys.compactMap { hosts[$0] }.filter { !$0.small && ($0.resizable || !fits(size($0, aim($0)), aim($0))) }
        if following { going?(its.map { ($0.window, goal($0, aim($0))) }) }
        // (Two windows of one app move one after the other: the one that lies over the other first (`pileAhead`), or a strip of it
        // was seen beside the divider, where the other one was open already, 2026-12-24.)
        for h in its.sorted(by: { aim($0).minX + aim($0).minY > aim($1).minX + aim($1).minY }) { write(h) }
    }
    func liveFollowers() -> (follow: Int, visible: Int) { (visible.keys.count { hosts[$0]?.small == false }, visible.count) }
    private func write(_ h: Host) {
        guard !h.writing else { h.again = true; return }
        h.writing = true
        Task {
            repeat {
                h.again = false
                let want = aim(h)
                h.asked = want
                h.quiet = sys.now() + 1
                _ = await put(h, goal(h, want), size: h.resizable, live: true)
                // (It goes no smaller, or its app is slow: under the pane beside it either way, `mend`.)
                if visible.count > 1, let got = sys.bounds(window: h.window)?.size {
                    let least = CGSize(width: got.width > want.width + 1 ? got.width : 0, height: got.height > want.height + 1 ? got.height : 0)
                    if least != h.least { h.least = least; look() }
                }
                if visible.count > 1, !following { hostedWindows?(shownList()) } // (each pane's hole where the pane is now)
                liveFrameLanded?(h.window)
            } while h.again
            h.writing = false
            h.quiet = sys.now() + 0.15
        }
    }

    // ---- closing ----

    func close(_ id: HostID) async { await closeOutOfSight(id) }
    func closeOutOfSight(_ id: HostID) async {
        if let h = hosts[id], h.isPrivate { return await closePrivate(h) } // (its own button: a page in it can ask first)
        await serial {
            guard let h = hosts[id] else {
                if let o = opening[id] { o.closes = true } else if id.raw.hasPrefix("app:") { quitUnseen(String(id.raw.dropFirst(4))) }
                return
            }
            if h.isPage, let copy = h.copy { leaving.append(Leaving(profile: h.target.copyWindow?.profile, copy: copy, pid: h.pid, window: h.window)) }
            changedAt = sys.now()
            let wasShown = visible[id] != nil, front = sys.frontApp() == h.pid
            if wasShown { hostedClosed?(h.window) }
            hosts[id] = nil
            if wasShown { gone(id) } else { goneThere(id) }
            if front { if let s = shown, let next = hosts[s] { _ = await bring(next) } else { await keysHome() } }
            forget(h)
            emit(.closed(id))
            count("closed")
            finish(h)
        }
    }
    // Out of what's shown: the rest of its split stays, or nothing is.
    func gone(_ id: HostID) {
        let several = visible.count > 1
        visible[id] = nil
        if shown == id { shown = visible.max { $0.value.z < $1.value.z }?.key }
        say(several: several)
    }
    private func forget(_ h: Host) {
        h.looking?.cancel()
        h.later?.cancel()
        guard safari?.app.pid != h.pid, !hosts.values.contains(where: { $0.pid == h.pid }) else { return } // (another window of its app's)
        unwatch(h.pid)
    }
    func unwatch(_ pid: pid_t) {
        observation?.unwatch(pid: pid)
        sys.stopWatchingOpens(pid: pid)
    }
    func watch(_ pid: pid_t) {
        _ = observation?.watch(pid: pid) { [weak self] note, number in self?.heard(pid, note, number) }
        hearsOpens(pid)
    }
    // The person's own opens of it, by its Dock icon or Spotlight.
    private func hearsOpens(_ pid: pid_t) { _ = sys.watchOpens(pid: pid) { [weak self] code in if code == 659 { self?.openedOutside[pid] = self?.sys.now() } } }
    // The app quits (Margin's) or gets its frame back (the person's), out of the way of the next pick.
    private func finish(_ h: Host) {
        if h.isPage { return closeLeaving() } // (its window alone, by its copy: its browser runs on)
        guard h.byMargin, case .app(let bundle) = h.target else {
            if beside.remove(h.pid) != nil { stays?() }
            givesBack(h.app, h.ax, h.window, to: h.original, sized: h.resizable, from: h.cameFrom)
            return saveMarker()
        }
        ends(h.app, bundle, window: h.window, asks: { await h.ax.asking(pid: h.pid, window: h.window) == true }) { [self] in // (over any of its windows)
            hosts[h.id] = h
            watch(h.pid)
            // (It can be over another one than its page's, which lay under that page: they all come with it, as they were.)
            let pages = Set(hosts.values.map(\.window)), seen = (sys.onScreenWindows() ?? []).filter { $0.pid == h.pid && $0.isWindow && !pages.contains($0.number) }.map(\.number)
            h.over = seen + (sys.serverWindows(pid: h.pid) ?? []).filter { $0.isWindow && !pages.contains($0.number) && !seen.contains($0.number) }.map(\.number)
        }
    }
    // One of the person's as it was before Margin had it: its Desktop, its place and size, and seen again.
    @discardableResult private func givesBack(_ app: HostApp, _ ax: HostAX, _ window: Int, to was: CGRect?, sized: Bool, from: UInt64?) -> Task<Void, Never> {
        let tied = goesHome(app, from, forGood: false)
        return Task {
            if let was { _ = await ax.setFrame(pid: app.pid, window: window, onScreen(was), size: sized) }
            // (Margin hides what isn't shown: its windows were gone until its Dock icon was clicked. Seen again on the
            // Desktop it's given back to, before that's no longer its only one.)
            if !pids.contains(app.pid) { _ = await ax.setHidden(false, for: app) }
            if tied { await sys.sleep(0.3); free(app) }
        }
    }
    // An app Margin started asked to quit. Only a question brings it back (`kept`: its window here again). One that just takes
    // its time came back over whatever the person had gone on to, its row with it, and quit a moment after. Picked again
    // meanwhile it's started again once it's gone, or used as it is if it lives on without its window, in the menu bar say.
    private func ends(_ app: HostApp, _ bundle: String, window: Int? = nil, asks: @escaping () async -> Bool, kept: (() -> Void)? = nil) {
        let id = HostTarget.app(bundle).id
        closing[bundle] = Task {
            let t0 = sys.now()
            var question = false
            @MainActor func stays() async -> Bool {
                question = await asks()
                return question || opening[id] != nil && sys.now() - t0 > 2 && window.map { sys.orderedIn(window: $0) != true } ?? true
            }
            var gone = await quits(app.pid, within: options.quitWait, asks: stays)
            while !gone, !quitting, !question, sys.now() - t0 < (opening[id] == nil ? 60 : 2 * options.quitWait) {
                if await stays() { break }
                await sys.sleep(0.2)
                gone = !sys.processRuns(pid: app.pid)
            }
            closing[bundle] = nil
            if gone || !sys.processRuns(pid: app.pid) { launched[app.pid] = nil; saveMarker(); return }
            guard question else { return note("\(id): runs on after its quit, asking nothing") } // (Margin's still, `launched`)
            // It asks something (unsaved work): its row again, in front. (Its row closed, `broughtForward` had
            // none to show: the question waited out of sight under another page, 2026-12-23.)
            note("\(id): didn't quit: kept, shown for its question")
            kept?()
            emit(.failed(id, .quit, "didn't quit"))
            if let comesBack { _ = await comesBack(bundle, false) } else { emit(.broughtForward(id)) }
        }
    }

    // An app asked to quit, politely, until it's gone: false when it runs on, for it asks the person something (`asks`) or
    // the time is over. The ask can be lost on its way: Safari never got it once, and ran on with no toolbars after Margin
    // had quit (2026-12-23). So it's asked up to three times, a second between.
    func quits(_ pid: pid_t, within: Double, asks: () async -> Bool = { false }) async -> Bool {
        let t0 = sys.now()
        var asked = -10.0, times = 0
        while sys.processRuns(pid: pid) {
            let t = sys.now()
            if t - t0 > within { break }
            if t - t0 > 0.5, await asks() { return false }
            if times < 3, t - asked > 1 {
                (asked, times) = (t, times + 1)
                let took = sys.terminate(pid: pid)
                if times > 1 || !took { count("a quit asked again"); note("pid \(pid): asked to quit, time \(times)\(took ? "" : ": not taken")") }
            }
            await sys.sleep(min(options.lookEvery, 0.02))
        }
        return !sys.processRuns(pid: pid)
    }

    // Its window went and it runs on: the person's is theirs again; Margin's own can have its next window on its way.
    private func runsOn(_ h: Host, shown: Bool) {
        guard !h.isSafari, case .app(let bundle) = h.target else { return }
        if h.byMargin { awaitsLate(h.id, bundle, shown: shown) } else { letGo(h) }
    }
    // One of the person's, not Margin's any more: on its own Desktop, and its later windows wherever the person is. (Its mark
    // goes first: `StageStay` puts it on Margin's Desktop as that's taken off.)
    private func letGo(_ h: Host) {
        guard !h.byMargin, !h.isSafari else { return }
        if beside.remove(h.pid) != nil { stays?() }
        goesHome(h.app, h.cameFrom)
        saveMarker()
    }
    // (Its display gone since: on the main one.)
    private func onScreen(_ r: CGRect) -> CGRect {
        let all = sys.screens().map(\.free)
        guard let main = all.first, !all.contains(where: { let part = $0.intersection(r); return part.width > 60 && part.height > 40 }) else { return r }
        return CGRect(x: main.minX, y: main.minY, width: min(r.width, main.width), height: min(r.height, main.height))
    }

    func drop(_ h: Host) {
        guard hosts[h.id] === h else { return }
        if h.isPrivate { privateAt = sys.now() }
        hosts[h.id] = nil
        forget(h)
        if visible[h.id] != nil { hostedClosed?(h.window); gone(h.id) } else { goneThere(h.id) }
    }

    // ---- what the apps do by themselves ----

    private func heard(_ pid: pid_t, _ note: HostAXNote, _ number: Int?) {
        guard !quitting else { return }
        let h = number.flatMap { n in hosts.values.first { $0.pid == pid && $0.window == n } }
        switch note {
        case .moved, .resized:
            // (Margin's own moves, a drag's included, wake nothing: 60 a second, each looked at again for two seconds.)
            guard let h else { return lookSoon() } // (a window of its own, moved out of its page or into it)
            if h.phase == .shown { minds(h, for: 0.3); boundsChanged?(h.window) }
            if h.inFull, !inOwnFull(h) { saysFull(true) } // (out of it by itself, in its place already)
            guard !following, h.phase == .shown, sys.now() > h.quiet, let b = sys.bounds(window: h.window), !near(b, h.asked ?? .zero) else { return }
            wake()
            if note == .resized || abs(b.width - (h.asked?.width ?? 0)) > 1 { h.sizing = sys.now() + 0.3 }
            if visible[h.id] != nil { hostedWindow?(shownWindow) } // (its hole with it)
            putBack(h)
        case .destroyed:
            wake()
            if let h { lost(h) } else { Task { await rekey(pid, gone: number); await asideGone(pid, number) } }
        case .miniaturized:
            wake()
            guard let h else { return lookSoon() }
            Task { _ = await h.ax.restore(pid: h.pid, window: h.window); if shown == h.id { _ = await serial { await bring(h) } } }
        case .created, .main, .focused:
            wake()
            look()
            lookSoon()
            for h in hosts.values where h.pid == pid && h.phase == .shown { readsButtons?(h.window) }
            if note == .focused, let number, !hidden, !(isFront(pid) && worksThere(pid, number)) { keysWent(to: number, of: pid) }
        case .hidden: hid(pid)
        case .shown: unhid(pid)
        default: wake()
        }
    }
    private var looksLater = false
    private func lookSoon() {
        guard !looksLater else { return }
        looksLater = true
        Task { await sys.sleep(0.06); looksLater = false; look() }
    }
    // The shell's own reads after something an app did: at most every 0.1 s, the last one never missed.
    private var wokeAt = -10.0, wakesLater = false
    private func wake() {
        let left = wokeAt + 0.1 - sys.now()
        guard left > 0 else { wokeAt = sys.now(); onWake?(); return }
        guard !wakesLater else { return }
        wakesLater = true
        Task { await sys.sleep(left); wakesLater = false; wokeAt = sys.now(); onWake?() }
    }
    // A window its app or the person moved or sized: back in its page once it's still and no button is held.
    private func putBack(_ h: Host) {
        h.looking?.cancel()
        h.looking = Task {
            defer { if !Task.isCancelled { h.looking = nil } }
            // (One whose title bar was out of its page, down at the screen's line: at once, nobody dragged it there. Only being
            // brought forward, it's up again by then.)
            var fell: Bool { h.asked.map { isLifted(h, $0) && (sys.bounds(window: h.window)?.minY ?? 0) > $0.minY + 1 } == true }
            let falls = fell
            repeat { await sys.sleep(falls ? 0.02 : 0.15) } while !Task.isCancelled && (sys.buttonsDown || (falls ? rising[h.window] != nil : sys.now() < h.sizing))
            if falls, near(sys.bounds(window: h.window), h.asked ?? .zero) { return }
            // (Not while another Desktop is shown: with the Dock up there macOS cuts it above that, and it's put right on the way back, `straighten`.)
            let there = stage(of: h.id).flatMap { stages[$0]?.window }
            guard !Task.isCancelled, hosts[h.id] === h, h.phase == .shown, !following, !isAway(there ?? marginWindow) else { return }
            let now = sys.now()
            var keeps = false
            if let b = sys.bounds(window: h.window), let a = h.asked, abs(b.width - a.width) > 1 || abs(b.height - a.height) > 1 {
                // (Not its double click's: the third one in ten seconds left it larger than its page.)
                h.ownSizes = h.ownSizes.filter { now - $0 < 10 } + (now - h.zoomedAt > 2 ? [now] : [])
                keeps = h.ownSizes.count > 2 // (it wants a size of its own: let it, in the middle)
                if let w = await h.ax.window(pid: h.pid, number: h.window), w.resizable != h.resizable { (h.resizable, h.kept) = (w.resizable, nil) }
            }
            // (Its app has it down at the screen's line again and again: left there, its title bar covered.)
            if let b = sys.bounds(window: h.window), let a = h.asked, isLifted(h, a), b.minY > a.minY + 1 {
                h.drops = h.drops.filter { now - $0 < 20 } + [now]
                if h.drops.count > 3 { staysFlat(h, a, "down at the screen's line \(h.drops.count) times in 20 s", falls: true); h.drops = [] }
            }
            count("put back")
            await serial { guard h.phase == .shown else { return }; await place(h, keepsSize: keeps, exactly: true); if there != nil { return }; if visible.count > 1 { hostedWindows?(shownList()) }; hostedWindow?(shownWindow) }
        }
    }
    func windowZoomed(_ window: Int) { hosts.values.first { $0.window == window }?.zoomedAt = sys.now() }
    func windowDragged(pid: pid_t, window: Int, ended: Bool = false) {
        guard let h = hosts.values.first(where: { $0.pid == pid && $0.window == window }), h.phase == .shown else { return }
        putBack(h)
    }

    // Its window went: the app's next one in its place (a splash, a chooser), else its row rests.
    private func lost(_ h: Host) {
        guard lent?.remaking != h.id else { return } // (another one is made round its page)
        h.looking?.cancel()
        h.looking = Task {
            defer { if !Task.isCancelled { h.looking = nil } }
            // (A splash or chooser is a new app's: one the person had open has no other window coming.)
            // (Nor one whose red button was just pressed. The click can be heard after its window's end.)
            let old = h.window, new = h.byMargin && sys.now() - h.openedAt < 20, at = h.asked ?? .zero
            var byHand = false
            @MainActor func hand() { byHand = byHand || sys.clicked(within: 1).map { CGRect(x: at.minX, y: at.minY, width: 90, height: 40).contains($0) } ?? false }
            hand()
            // (Its loader while that's waited for, not an empty page.)
            var loads = false
            let loader = new && !byHand ? Task {
                await sys.sleep(0.5)
                guard !Task.isCancelled, !byHand, shown == h.id, visible.count == 1, hosts[h.id] === h, !switching else { return }
                loads = true
                loading?(h.id)
            } : nil
            defer { loader?.cancel(); if loads { loading?(nil) } }
            // (Said while it still fades out: left to the next poll, the page stood empty for two seconds, 2026-12-23.)
            let from = sys.now()
            while sys.bounds(window: old) != nil, sys.orderedIn(window: old) != false {
                guard sys.now() - from < 1, !Task.isCancelled else { return }
                await sys.sleep(0.02)
            }
            if h.isPage { return await pageGone(h) } // (never another of its browser's windows in its place)
            if new, !byHand { await sys.sleep(0.02); hand() }
            let wait = new && !byHand ? options.nextWindowWait : 0.5
            // (Never asked for one, as a Dock icon's click does: the window just closed was back by itself.)
            let next = await findWindow(h.pid, ax: h.ax, byMargin: h.byMargin, except: [old], for: max(0.15, wait - (sys.now() - from)), reopens: false) { false }
            guard hosts[h.id] === h else { return }
            guard let next, sys.processRuns(pid: h.pid) else {
                let quit = !sys.processRuns(pid: h.pid)
                let front = sys.frontApp() == h.pid, wasShown = shown == h.id && !byHand
                drop(h)
                if quit { launched[h.pid] = nil; saveMarker(); anew(h, shown: wasShown) } else { runsOn(h, shown: wasShown) }
                note("\(h.id): \(quit ? "quit" : "its window closed")")
                emit(quit ? .quitByUser(h.id) : .windowClosed(h.id))
                if front || quit && here(asEnded: h.pid) { await afterLoss() }
                return
            }
            note("\(h.id): its window \(old) gone, \(next.number) in its place")
            count("next window taken")
            let lay = h.kept?.got ?? at
            (h.window, h.resizable, h.asked, h.kept, h.buttonsKnown) = (next.number, next.resizable, nil, nil, false)
            // (Given back as this one was. Another tab of the same window lies where Margin had that one: the place known is theirs.)
            if !h.byMargin { if let its = sys.bounds(window: next.number), !near(its, lay, 2) { h.original = its }; saveMarker() }
            await comesIn(h)
        }
    }
    // Its new window where its last one was.
    func comesIn(_ h: Host) async {
        await serial {
            if let n = stage(of: h.id) { stages[n]?.changed = true; await place(h); return await readButtons(h) }
            guard h.phase == .shown || visible[h.id] != nil else { await place(h); return }
            await place(h)
            await readButtons(h)
            expects?(visible.keys.compactMap { hosts[$0]?.window })
            if shown == h.id { _ = await bring(h) }
            say(several: visible.count > 1)
        }
    }
    // ---- Margin hidden (its menu, ⌘H, another app's Hide Others): all it holds with it ----

    // (Meanwhile nothing is looked at: their windows are gone from the screen, not closed.)
    private(set) var hidden = false { didSet { if hidden != oldValue { stays?() } } } // (no swipe is listened for: `hearsSwipes`)
    // (By their windows: macOS says of an app with no Dock icon that it isn't hidden, however it is.)
    private func inView(_ its: Set<pid_t>) -> Set<pid_t> { Set((sys.onScreenWindows() ?? []).filter { $0.isWindow && its.contains($0.pid) }.map(\.pid)) }
    private func hide(_ on: Bool, _ its: Set<pid_t>) async {
        defer { if on { hidAt = sys.now() } } // (their own word of it can come a little later: `hid`)
        // (A window that comes back while the Dock has its strip is cut to the height above it.)
        if !on { let t0 = sys.now(); while clear?() == false, sys.now() - t0 < 0.4 { await sys.sleep(0.004) } }
        var apps = Dictionary(hosts.values.map { ($0.pid, ($0.ax, $0.app)) }, uniquingKeysWith: { a, _ in a })
        if let run = safari { apps[run.app.pid] = (run.ax, run.app) }
        // (The app in front last: as it goes macOS makes the next one the front app, and one just hiding as well came
        // straight back for it, on the Desktop by itself, 2026-12-23.)
        let front = on ? inFront : nil
        for some in [its.filter { $0 != front }, its.filter { $0 == front }] {
            var left = 0
            for (ax, app) in some.compactMap({ apps[$0] }) { left += 1; Task { _ = await ax.setHidden(on, for: app); left -= 1 } }
            let t0 = sys.now()
            while left > 0, sys.now() - t0 < 0.5 { await sys.sleep(0.003) } // (one that doesn't answer isn't waited for)
            // (Some answer before they've gone, Maps by 10 ms.)
            while on, !some.isEmpty, sys.now() - t0 < 0.25, !inView(some).isEmpty { await sys.sleep(0.003) }
        }
    }
    private var hidings = 0
    // (An app hides as a whole, and a small link window on the person's own Desktop is Safari's too: it went with Margin as they
    // read it. So Safari stays till that's closed, its pages on Margin's Desktop, seen by nobody.)
    var goAway: Set<pid_t> {
        guard let run = safari, quickComes || !quickWindows.isEmpty, ownDesktop?() ?? 0 != 0 else { return pids }
        return pids.subtracting([run.app.pid])
    }
    func hideAll() async {
        letGo()
        hidings += 1
        (hidden, asleep, hidAt, alone) = (true, [], sys.now(), nil)
        await serial { await hide(true, goAway) }
        let t0 = sys.now()
        while let f = inFront, goAway.contains(f), sys.now() - t0 < 0.2 { await sys.sleep(0.003) } // (macOS makes another the front one)
        Task {
            for wait in [0.15, 0.35] {
                await sys.sleep(wait)
                guard hidden, !quitting, case let back = inView(goAway), !back.isEmpty else { continue }
                count("hidden again: it came back by itself")
                note("pid \(back.sorted()): back by itself with Margin hidden: hidden again")
                await hide(true, back)
            }
        }
    }
    // Shown again: what's seen first, with its keys if Margin is the app in front, then the rest, under Margin's base.
    func showAll() async {
        guard hidden else { return }
        let seen = Set(visible.keys.compactMap { hosts[$0]?.pid }), mine = hidings
        await serial { stand(seen); await hide(false, seen.union(pidsApart)) }
        guard mine == hidings else { return } // (hidden again meanwhile: that comes after this one, and it stays so)
        (hidden, shownAt) = (false, sys.now())
        wakeSleepers()
        returning = nil
        if isFront(own) || seen.contains(where: isFront) { comeBack(looked: true) } else { raiseShown() }
        await returning?.value
        _ = await serial { await placeAll(visible.keys.compactMap { hosts[$0] }) } // (there already, unless macOS moved one as it came back)
        let asides = hides ? pids.filter(staged) : []
        asleep = pids.subtracting(seen).subtracting(asides).subtracting(pidsApart)
        await wake()
        restack?()
        look()
        if let id = alone, hosts[id] != nil, visible[id] == nil { emit(.broughtForward(id)) }
        alone = nil
    }
    // Hidden still after Margin was shown again. Each window comes back right under the active app's, over the other part of
    // a split for as long as it takes to be put under it (a tenth of a second, 2026-12-23): so once an app alone fills the
    // page with the keys, or as it's picked.
    var asleep: Set<pid_t> = []
    private func wake() async {
        guard !asleep.isEmpty, !hidden, !quitting, !switching else { return }
        if let id = shown, let h = hosts[id] {
            guard visible.count == 1, isFront(h.pid), near(sys.bounds(window: h.window), visible[id]?.rect ?? placement.page, Self.crop + 40) else { return }
        } else { guard visible.isEmpty, isFront(own) else { return } }
        let its = asleep.intersection(pids)
        asleep = []
        await hide(false, its)
        // (Some say they're back before their windows are.)
        for wait in [0, 0.1, 0.2] { await sys.sleep(wait); restack?() }
    }

    // ---- one of its apps hidden, or shown again, by something else than Margin ----

    // ⌘H over a page takes all of Margin, and so does any other way to hide the app in front: Hide in its own menu or its Dock
    // icon's, ⌥ with a click on another app. (It left a hole in the page, or came straight back.) Back in its place instead if
    // it wasn't in front, or if Margin's own Dock icon was clicked with ⌥, which hides the app left.
    var goesToo: (() -> Void)?
    var unhides: (() -> Void)? // Margin back from hiding, not activated
    private var hidAt = -10.0, shownAt = -10.0 // when Margin last hid any of them itself, and when all of it was last shown again
    private var alone: HostID? // the app opened with Margin hidden
    private func hid(_ pid: pid_t) {
        // (Some say so late. And Margin hides some by itself, never the person: with Stage Manager on the one before at a switch,
        // `inPlaceOf`, and two side by side while another Desktop is shown, `onSpace`.)
        guard !hidden, !quitting, !switching, !parted, sys.now() - max(shownAt, changedAt, hidAt) > 1 else { return }
        let its = hosts.values.filter { $0.pid == pid && visible[$0.id] != nil }
        if its.isEmpty, pidsApart.contains(pid) { return } // (in view on another Desktop: out of hiding as that's the one in use, `turn`)
        guard !its.isEmpty else { // (out of sight: out of hiding there, or as it's picked. Never one kept hidden there, nor Safari, which starts so.)
            if !(hides && staged(pid)), hosts.values.contains(where: { $0.pid == pid && !$0.ofSafari }) { asleep.insert(pid) }
            return
        }
        // (An app that hides as its window closes, its red button just pressed or its window gone by now. Its row rests, as at
        // any window closed.)
        let only = its.count == 1 && its[0].isPage == false ? its[0] : nil
        func closed(_ h: Host) {
            drop(h)
            runsOn(h, shown: false)
            note("\(h.id): hid as its window was closed")
            emit(.windowClosed(h.id))
            Task { await afterLoss() }
        }
        if let h = only, minimized([h.window], within: 1) || sys.bounds(window: h.window) == nil { return closed(h) }
        let led = fronts.pid == pid || fronts.was == pid && sys.now() - fronts.at < 1
        func goes() {
            count("hidden by itself: Margin with it")
            note("pid \(pid) hidden from outside while in front: all of Margin with it")
            goesToo?()
        }
        // (With ⌥ held it depends on whose icon or window was clicked: known once that one is in front.)
        if led, !sys.heldModifierKeys().contains("option") {
            guard let h = only else { return goes() }
            // (Closed by its menu or a key, and only taken off the screen: a hidden app still has the window that was in front by
            // Accessibility, one that closed it has not.)
            Task {
                let its = await h.ax.windows(pid: pid)
                guard !hidden, !quitting, hosts[h.id] === h, visible[h.id] != nil else { return }
                if let its, !its.contains(where: { $0.number == h.window }) { closed(h) } else { goes() }
            }
            return
        }
        Task {
            await sys.sleep(0.15) // (another app's Hide Others takes Margin too, a moment later)
            guard !hidden, !quitting, visible.keys.contains(where: { hosts[$0]?.pid == pid }), inView([pid]).isEmpty else { return }
            if led, left(since: nil) { return goes() }
            count("hidden from outside: back")
            note("pid \(pid) hidden from outside while shown: back in its place")
            await serial { if !hidden { stand([pid]); await hide(false, [pid]) } }
            if isFront(own) { comeBack(looked: true) } else { raiseShown() }
            await returning?.value
            restack?()
            look()
        }
    }
    // (Show All: one out of sight comes right under the front app's window. Under what's shown again: by `look` while that or
    // Margin is in front, else here, just after Margin came back with it too.)
    private func unhid(_ pid: pid_t) {
        guard !hidden, !quitting, !switching, !parted else { return }
        asleep.remove(pid)
        look()
        lookSoon()
        guard left(since: nil), !visible.keys.contains(where: { hosts[$0]?.pid == pid }) else { return }
        raiseShown()
        Task { await returning?.value; restack?() }
    }

    // The front app, and the one before it.
    private var fronts = (pid: pid_t(0), was: pid_t(0), at: -10.0)
    // Whether the person was here as `pid`, one of the apps held, ended: Margin or an app of its own in front, or that one a
    // moment ago (macOS makes another the front one as it goes).
    private func here(asEnded pid: pid_t) -> Bool {
        let ours = { [self] in $0 == own || $0 == pid || pids.contains($0) } as (pid_t) -> Bool
        return !hidden && (fronts.pid == 0 || ours(fronts.pid) || fronts.was == pid && sys.now() - fronts.at < 1.5)
    }
    func afterLoss() async {
        // (What's shown not in view: hidden just now from outside, and macOS made one out of sight the front app for it. Its
        // own word comes first, `hid`.)
        if desktopAway { return }
        if let h = shown.flatMap({ hosts[$0] }), sys.orderedIn(window: h.window) == false { await sys.sleep(0.05) }
        // (Looked up in its turn: the item before was brought over the one just picked.)
        await serial { if let s = shown, let next = hosts[s] { _ = await bring(next) } else { await keysHome() } }
        expectShown()
        restack?() // (the one that was in front is under Margin's page again: seen round a smaller app else, till the next look)
        look()
    }
    // Only what's shown is there, or on its way. (One that came in front by itself: its buttons' cover stayed, on what's shown,
    // till the next switch.)
    private func expectShown() { if !switching { expects?(visible.keys.compactMap { hosts[$0]?.window }) } }
    func appQuit(_ pid: pid_t) {
        guard !quitting, !sys.processRuns(pid: pid) else { return }
        openedOutside[pid] = nil
        defer { wakeSleepers() }
        let its = hosts.values.filter { $0.pid == pid }
        if safari?.app.pid == pid { safariQuit() } else { (browserAsks[pid], bars[pid]) = (nil, nil); leaving.removeAll { $0.pid == pid } }
        guard !its.isEmpty else {
            if launched[pid] != nil, closing.isEmpty { launched[pid] = nil; saveMarker() }
            return
        }
        let wasShown = its.contains { visible[$0.id] != nil }, shownAlone = visible.count == 1 ? shown : nil
        for h in its { drop(h) }
        launched[pid] = nil
        saveMarker()
        for h in its {
            note("\(h.id): quit")
            emit(.quitByUser(h.id))
            anew(h, shown: shownAlone == h.id)
        }
        if wasShown, here(asEnded: pid) { Task { await afterLoss() } }
    }
    private func anew(_ h: Host, shown: Bool = false) { if h.byMargin, case .app(let bundle) = h.target { endedByItself(h.id, bundle, shown: shown) } }

    // An app came in front. One under Margin's base: the person opened it from outside (its row then), or it did so by
    // itself (what's shown again).
    func frontChanged(_ pid: pid_t?) {
        guard let pid, !quitting else { return }
        if pid != fronts.pid { fronts = (pid, fronts.pid, sys.now()); leftTo = nil }
        frontAt[pid] = sys.now()
        if forPerson[pid] != nil { return }
        if let run = safari, run.app.pid == pid, run.asksNow { return } // (its question is on the screen, for the person to answer)
        guard !hidden else {
            // (One of its apps opened with Margin hidden, by its Dock icon or ⌘Tab: never there without Margin. One that comes
            // back by itself as all of it goes isn't that, `hideAll`, nor Safari as a small link window of its is clicked.)
            if goAway.contains(pid), sys.now() - hidAt > 0.7 { alone = hosts.values.first { $0.pid == pid && !$0.isPage }?.id; unhides?() }
            return
        }
        if worksThere(pid) { return }
        // (One of the shown app's other windows just minimized by its yellow button, the pointer still on it: Stage Manager's
        // doing, before it has another app's windows in, `ownGone`.)
        if pid != own, !pids.contains(pid), let id = shown, let h = hosts[id], minimized(seconds, within: 1) {
            count("in front again after a window minimized")
            note("a window of its own minimized by its button: what's shown in front again")
            Task { _ = await serial { visible[id] != nil ? await bring(h) : true } }
            return
        }
        if byTidying(pid) {
            count("in front again after the others hid")
            note("pid \(pid) in front as an app out of sight hid: what's shown in front again")
            Task { await afterLoss() }
            return
        }
        look()
        if pid != own, !itsApps.contains(pid) { outsideFront(pid); if goesAway(to: pid) { swipeBegan(); Task { await sys.sleep(SwipeTap.keyTakes); swipeEnded(givenUp: true) } } }
        if pids.contains(pid) { ownStage(pid) } else if pid != own { holdsItsStage() }
        // (Back by one app of a split: macOS brings that one's window alone.)
        let seen = visible.keys.contains { hosts[$0]?.pid == pid }
        // (One not shown, over what is for a moment: its buttons covered there too.)
        if !held, !seen, let h = hosts.values.first(where: { $0.pid == pid && !$0.isPage }) { expects?(visible.keys.compactMap { hosts[$0]?.window } + [h.window]) }
        if visible.count > 1, seen {
            uncover()
            // (Its windows come on top up to 50 ms after it's the front app: under the panes beside it again, not at the next look, and
            // one of its that isn't shown out of the other pane, where it stood for up to 2 s, 2026-12-25.)
            if !unders.isEmpty || !unseen.isEmpty { Task { for wait in [0.03, 0.03, 0.06, 0.1] { await sys.sleep(wait); if !quitting, inFront == pid { look() } } } }
        }
        // (A split's other app picked by its Dock icon or ⌘-Tab: its pane is the one in use.)
        if visible.count > 1, !held, let h = visible.keys.compactMap({ hosts[$0] }).first(where: { $0.pid == pid && !$0.isPage }), h.id != shown, hosts[shown ?? h.id]?.pid != pid,
           sys.now() - (openedOutside[pid] ?? -10) < 2 || sys.now() - changedAt > 1 && sys.commandKey(within: 0.5) {
            let known = openedOutside.removeValue(forKey: pid) != nil
            if known || !turnsPast(h) { onTurn?(h.id) }
        }
        // (One still starting that nobody waits for any more: what was picked since has the keys. Its window isn't held yet.)
        if !held, !seen, let id = starting[pid], hosts[id] == nil, opening[id]?.picks == 0, !switching, sys.now() - (openedOutside[pid] ?? -10) > 2 { Task { await afterLoss() }; return }
        guard !held, !seen, !hosts.isEmpty, let h = order().lazy.compactMap({ n in self.hosts.values.first { $0.window == n && $0.pid == pid } }).first ?? hosts.values.first(where: { $0.pid == pid }) else { return }
        // (The person works in a window of its own beside Margin: what's shown took the front from it at each click.)
        if h.isPage || sys.now() - (openedOutside[pid] ?? -10) > 2, worksBeside(pid) {
            leftTo = pid
            expectShown()
            lookSoon() // (all its windows come forward with it, a page made ready ahead over what's shown too, 2026-12-25)
            return note("pid \(pid) in front by a window of its own on another display or Space: left to it")
        }
        // (On another Desktop: macOS picked it by itself, an app there quit, and that's no reason to go to Margin's. Or the
        // person did, by ⌘Tab: then macOS goes there now, and it's shown as that Desktop is, `onSpace`.)
        if sys.now() - (openedOutside[pid] ?? -10) > 2, desktopAway {
            pickedAway = h.isPage ? nil : h.id
            expectShown()
            return note("\(h.id): in front with another Desktop shown: left so")
        }
        // (A browser in front says nothing of which page: what's shown again.)
        if h.isPage { note("\(h.app.bundleId) in front by itself: \(shown.map { "\($0) again" } ?? "Margin again")"); Task { await afterLoss() }; return }
        if PublicOnly.on, sys.now() - (fronted[pid] ?? -10) > 1.5, sys.now() - h.openedAt > 3 { return emit(.broughtForward(h.id)) }
        // (By ⌘-Tab too, one with a Dock icon: nothing else says it was the person. Decided 2026-12-07.)
        if sys.now() - (openedOutside[pid] ?? -10) < 2 || sys.now() - max(changedAt, fronted[pid] ?? -10) > 1 && sys.policy(pid: pid) == .regular && sys.commandKey(within: 0.5) {
            openedOutside[pid] = nil
            return emit(.broughtForward(h.id))
        }
        count("came in front by itself")
        note("\(h.id): in front by itself, not shown: \(shown.map { "\($0) again" } ?? "Margin again")")
        Task { await afterLoss() }
    }

    // An app in front by a window of its own that Margin doesn't hold and that isn't over it: on another display, or on
    // another Space. (Its first one, or the one under the pointer: a click can say so before that window is raised. Never one
    // Margin has it make, `passing`. `gone`: one just closed, listed a while yet.)
    private var leftTo: pid_t?
    // What Margin holds out of sight: never the window with the keys, wherever in its app's order. (A page made ready ahead came
    // before the small window in front on another display, and ⌘W there closed Margin's tab, 2026-12-25.)
    var unseen: Set<Int> { Set(hosts.values.filter { visible[$0.id] == nil && stage(of: $0.id) == nil }.map(\.window) + leaving.compactMap(\.window) + (safari?.others ?? []) + popupsAway + forgotten) }
    private func worksBeside(_ pid: pid_t, gone: Int? = nil) -> Bool {
        guard let list = sys.onScreenWindows() else { return false }
        let base = list.first { $0.number == marginWindow }?.bounds ?? .null, mine = Set(hosts.values.map(\.window)), at = sys.pointer(), unseen = unseen
        return list.filter { $0.pid == pid && $0.isWindow && $0.number != gone && !unseen.contains($0.number) && !passing($0) }.enumerated().contains { i, w in
            (i == 0 || at.map { w.bounds.contains($0) } == true) && !mine.contains(w.number) && !w.bounds.intersects(base)
        }
    }
    // The person's last window beside Margin closed: its keys are with nobody then (an app with no Dock icon), or with one that waits.
    private func asideGone(_ pid: pid_t, _ gone: Int?) async {
        guard leftTo == pid, !quitting, !hidden, !held, isFront(pid), !worksBeside(pid, gone: gone) else { return }
        leftTo = nil
        await afterLoss()
    }

    // Every window of a split over other apps' again, asked until it's so (a raise as an app comes in front can be lost).
    private var uncovering: Task<Void, Never>?
    private func uncover() {
        uncovering?.cancel()
        uncovering = Task {
            for wait in [0, 0.03, 0.06, 0.12, 0.2, 0.3] {
                await sys.sleep(wait)
                guard !Task.isCancelled, !quitting, visible.count > 1, let f = sys.frontApp(), pids.contains(f) else { return }
                if !switching, !desktopAway, !parted, covered() { // (away: Safari's in front with a window of its own there)
                    count("a split's other window raised")
                    let its = visible.keys.compactMap { hosts[$0] }.filter { $0.pid == f }
                    raiseShown(besides: its.count == 1 ? its[0].window : nil)
                }
            }
        }
    }
    // Another app's window over one of these (none said: what's shown), where Margin is. (One off every display or on another one
    // counted too, as long as it was in front: at each press in a pane that lies under another the app over it was the front one
    // again for 0.12 s, all of the one pressed pale and back, 2026-12-26.)
    private func covered(_ windows: Set<Int>? = nil) -> Bool {
        var left = windows ?? Set(visible.keys.compactMap { hosts[$0]?.window })
        let list = sys.onScreenWindows() ?? [], own = pids.union([self.own]), base = list.first { $0.number == marginWindow }?.bounds ?? .infinite
        for w in list where w.layer == 0 && !left.isEmpty {
            if left.remove(w.number) == nil, !own.contains(w.pid), w.alpha > 0, w.bounds.width >= 100, w.bounds.height >= 60, w.bounds.intersects(base) { return true }
        }
        return false
    }

    // What's over the page, from the front as far as the last window shown there:
    // - A second window of an app shown (a dialog, its settings, a page's popup), reaching past the page: let in front of
    //   Margin. (One lying under the page is nobody's to see.)
    // - Anything else Margin holds has no place there (a page's window ⌘` brought up, one an app opened by itself beside a
    //   split): what's shown over it again, or, right under it, Margin's base.
    // - One attached to a window shown (a popover, a sheet, the button macOS puts beside a selection): the window server keeps
    //   the two together, nothing goes between them. Let in front of Margin it brought its app's whole window with it, its
    //   buttons, its corners and its shadow (2026-12-23). It stays under Margin's as that window does, seen in the page; what
    //   of a popover lies past the page is seen through Margin there (`letsThrough`), for as long as it's up.
    private var letIn: Int?
    private var alongside: Set<Int> = [] // known as attached by where Margin's panel lands, asked under it (`standsWith`)
    func standsWith(_ window: Int) { if alongside.insert(window).inserted { note("window \(window) is one with its app's"); look() } }
    private func isAttached(_ window: Int, to shown: Set<Int>) -> Bool { alongside.contains(window) || sys.associatedWindows(window).map { !shown.isDisjoint(with: $0) } ?? false }
    // Those past the page: how much larger each one's window is than what's drawn of it, on each side (nil: not one of these, or
    // its app hasn't said so yet).
    private var popovers: [Int: NSEdgeInsets?] = [:]
    private var through: [Int: CGRect] = [:]
    private var watchingThrough = false
    private func letThrough(_ list: [ServerWindow]) {
        popovers = popovers.filter { p in list.contains { $0.number == p.key } }
        for w in list where popovers[w.number] == nil {
            popovers[w.number] = .some(nil)
            guard hosts.values.first(where: { $0.pid == w.pid })?.web != true else { continue }
            // (An app busy as it opens says nothing yet: asked again.)
            Task {
                for wait in [0.0, 0.1, 0.3, 0.8] {
                    await sys.sleep(wait)
                    guard popovers[w.number] != nil else { return }
                    guard let kind = await sys.attached(pid: w.pid, at: CGPoint(x: w.bounds.midX, y: w.bounds.midY)) else { continue }
                    if let room = Self.room(kind, sys.bounds(window: w.number) ?? w.bounds), popovers[w.number] != nil { popovers[w.number] = room; look() }
                    return
                }
            }
        }
        lets(Dictionary(list.filter { !fading.contains($0.number) }.compactMap { w in drawn(w.number, w.bounds).map { (w.number, $0) } }, uniquingKeysWith: { a, _ in a }))
    }
    // A popover's window has its arrow's room all round, an alert's 75 pt for its shadow, a save panel's none at all: where a
    // sheet is drawn is its app's word (taken for an alert, a wide save panel in a split was cut off by the sidebar, 2026-12-23).
    static func room(_ kind: AttachedWindow, _ b: CGRect) -> NSEdgeInsets? {
        switch kind {
        case .other: return nil
        case .popover: return NSEdgeInsets(top: 12.5, left: 12.5, bottom: 12.5, right: 12.5)
        case .sheet(let its):
            guard let its, its.width > 20, its.height > 20, b.insetBy(dx: -1, dy: -1).contains(its) else { return NSEdgeInsets() }
            return NSEdgeInsets(top: max(0, its.minY - b.minY), left: max(0, its.minX - b.minX), bottom: max(0, b.maxY - its.maxY), right: max(0, b.maxX - its.maxX))
        }
    }
    private func drawn(_ n: Int, _ b: CGRect) -> CGRect? {
        guard let room = popovers[n] ?? nil else { return nil }
        let its = CGRect(x: b.minX + room.left, y: b.minY + room.top, width: b.width - room.left - room.right, height: b.height - room.top - room.bottom)
        return its.width > 20 && its.height > 20 ? its : b
    }
    private func lets(_ now: [Int: CGRect]) {
        guard now != through else { return }
        through = now
        saysThrough()
        guard !now.isEmpty, !watchingThrough else { return }
        // (Gone, or on its way out: Margin whole again at once, never its bare ground where the popover was.)
        watchingThrough = true
        Task {
            var most: [Int: Double] = [:]
            while !through.isEmpty, !quitting, !hidden {
                await sys.sleep(1.0 / 60)
                var left = through
                for n in through.keys {
                    guard let w = sys.windowOnScreen(n), w.onScreen, w.alpha > (most[n] ?? 0) - 0.02 else { left[n] = nil; fading.insert(n); continue }
                    most[n] = max(most[n] ?? 0, w.alpha)
                    if let b = sys.bounds(window: n), let its = drawn(n, b) { left[n] = its }
                }
                lets(left)
            }
            watchingThrough = false
        }
    }
    private var fading: Set<Int> = []
    var letsThrough: (([CGRect]) -> Void)?
    // (With what hangs from a browser's toolbar, where that reaches past its page: the bar of a split's half below it, and the
    // gap between the two, went across the panel.)
    func saysThrough() { letsThrough?(Array(through.values) + hungPast) }
    private(set) var seconds: Set<Int> = [] // the shown apps' second windows, whichever side of the page
    private(set) var small: Set<Int> = [] // their windows too small to be one (Safari's line with a link's address)
    // The session's state changed. A pick over: its item's own windows over its page again (another tab in front in the same
    // window asks nothing here, nor its row picked again once a click put the page over them).
    private var asked: Set<String> = []
    func itemsChanged() {
        topsChange()
        let before = asked
        asked = askedFor()
        guard safari?.popups.isEmpty == false else { return }
        look()
        let back = before.subtracting(asked).isEmpty ? [] : popupsBehind()
        if !back.isEmpty { Task { await raisePopups(back); look() } }
    }
    func look() {
        guard !hidden, untold == nil else { return }
        let list = sys.onScreenWindows()
        if let list { sortWindows(list); looksForUnasked(list) }
        let seen = visible.keys.compactMap { hosts[$0] }.filter { !inOwnFull($0) } // (on its way there it was raised over Margin's, again and again)
        guard !seen.isEmpty else {
            // (Its place empty, what's shown at its film: another page of its browser's over that.)
            if atFilm, !following, !switching, let list, let base = list.firstIndex(where: { $0.number == marginWindow }), case let held = Set(heldWindows), list[..<base].contains(where: { held.contains($0.number) }) { restack?() }
            (seconds, small) = ([], [])
            letThrough([])
            return letInFront(nil)
        }
        guard let list else { return }
        // (Another Desktop shown, or another app's full screen: none of it is there to look at. The windows gone from view
        // were taken for minimized ones, and Margin came back by itself each time it was left.)
        guard let base = list.first(where: { $0.number == marginWindow })?.bounds else { (seconds, small) = ([], []); letThrough([]); return letInFront(nil) }
        if unsettled { settlesThere(0.1) }
        let now = Set(seen.map(\.window)), its = Set(seen.map(\.pid)), all = pids, under = Set(heldWindows).subtracting(now)
        let before = seconds
        seconds = Set(list.filter { $0.isWindow && its.contains($0.pid) && !now.contains($0.number) && !under.contains($0.number) }.map(\.number))
        small = Set(list.filter { !$0.isWindow && its.contains($0.pid) }.map(\.number))
        if case let lost = before.subtracting(seconds), !lost.isEmpty { Task { await ownGone(lost) } }
        // (In a split its own part: over the divider or another part, Margin's lines were drawn across it.)
        let pages = (visible.count > 1 ? visible.values.compactMap(\.rect) : [placement.page]).map { $0.insetBy(dx: -8, dy: -8) }
        var left = now, extra: Int?, stray: ServerWindow?, loose = false, past: [ServerWindow] = []
        for w in list {
            if left.remove(w.number) != nil { continue }
            if w.isWindow, !all.contains(w.pid), w.pid != own, w.bounds.intersects(base), !outsideSeen.contains(w.number) { outsideOver(w) }
            if w.number == marginWindow || loose { break } // (nothing under Margin's base is seen: a switch on its way, its page not up yet)
            // (One wholly on another display is over nothing of Margin's: the person works there. Taken for one over the page, a
            // window of Safari's own there lost the keys to the page at each click.)
            guard w.isWindow, w.bounds.intersects(base), all.contains(w.pid), !quickWindows.contains(w.number), !passing(w) else { continue }
            let astray = !seconds.contains(w.number)
            if left.isEmpty { loose = astray } else if astray { stray = stray ?? w } else if left == now, !pages.contains(where: { $0.contains(w.bounds) }) {
                if isAttached(w.number, to: now) { past.append(w) } else if inPlace?.pid != w.pid { extra = w.number }
            }
        }
        if !fading.isEmpty { fading.formIntersection(list.map(\.number)) }
        missing(seen.filter { h in (!h.isCopys || h.isPrivate) && !list.contains { $0.number == h.window } })
        let tops = left == now ? [] : overTop(list, seen)
        for w in tops where (popovers[w.number] ?? nil) == nil { popovers[w.number] = NSEdgeInsets() } // (all of its window: nothing's asked of its browser)
        letThrough(left == now ? [] : past + tops.filter { w in !past.contains { $0.number == w.number } })
        letInFront(left == now ? nil : extra)
        if loose { restack?() }
        if let stray { strayed(stray) }
        // (Mission Control's own while it's open and till all have landed: a window raised in there and all of them jump. Looked at again then.)
        let still = !parted && !overview() && !landing() && lent?.opens != true
        if visible.count > 1, case let pairs = pairs(seen) {
            if Set(pairs.map(\.low)) != unders, !following { hostedWindows?(shownList()) }
            if still, !Self.lie(pairs, list.map(\.number)), !turnsOnItself(list, pairs), !mendsLater(list, its, pairs) { mend() }
            if !pairs.isEmpty { repiled?() }
        }
        // (Under Margin's base: another app's window was over them as Mission Control closed, macOS had raised just one of a split's, and
        // its other parts stood empty for good, 2026-12-25.)
        // (Under another Margin window, in use now: right, till what that one shows comes, or this lot is put away.)
        if still, !following, !switching, inUse?() != false, case let sunk = left.intersection(list.map(\.number)), !sunk.isEmpty, !mendsLater(list, its, []) {
            let before = mends.tries
            mend()
            if mends.tries != before { note("windows \(sunk.sorted()) under Margin's own: in front again") }
        }
    }
    // What a browser hangs from the top of its page's window by itself, its find field (⌘F, too small to count as a window) or a
    // question of its own: half of it lies past the page, where Margin's toolbar was drawn over it. (With its own toolbar there
    // for a moment, what hangs from that is `whileOpen`'s.)
    private func overTop(_ list: [ServerWindow], _ shown: [Host]) -> [ServerWindow] {
        guard lent == nil, case let its = shown.filter({ $0.isCopys && !$0.ofSafari }), !its.isEmpty else { return [] }
        return list.filter { w in
            w.layer == 0 && w.alpha > 0 && w.bounds.width >= 160 && w.bounds.height >= 24 && its.contains { h in
                let page = h.rect ?? placement.page
                return h.pid == w.pid && h.window != w.number && w.bounds.minY < page.minY - 1 && w.bounds.maxY > page.minY + 4
                    && w.bounds.minX > page.minX - 12 && w.bounds.maxX < page.maxX + 12 && sys.associatedWindows(w.number)?.contains(h.window) == true
            }
        }
    }
    // A window shown that its app took off the screen and didn't close (a chooser as its project comes, a chat's at Close): nothing
    // says so, the page stood empty, and every later pick of it failed. Its app's next one then, or its row rests. (Hidden or
    // minimized, their own words come first: `hid`, `heard`.)
    private var out: Set<Int> = []
    private func missing(_ its: [Host]) {
        out.formIntersection(its.map(\.window))
        guard !switching, !parted else { return }
        for h in its where out.insert(h.window).inserted {
            let n = h.window
            Task {
                await sys.sleep(0.6)
                @MainActor func still() -> Bool { out.contains(n) && hosts[h.id] === h && h.window == n && visible[h.id] != nil && sys.orderedIn(window: n) == false && !hidden && !quitting && !parted && !desktopAway }
                while still(), switching || h.looking != nil { await sys.sleep(0.1) }
                guard still() else { out.remove(n); return }
                count("a window taken off the screen")
                note("\(h.id): its window \(n) off the screen, not closed")
                out.remove(n)
                lost(h)
            }
        }
    }
    // (While Margin or an app shown is in front: else `frontChanged` says whose turn it is. Asked a few times only: one
    // that keeps coming back is left. Counted anew at each pick of the person's, `focus`: a few clicks to and fro between a page
    // and an app used them up, and the page made ready ahead stood over the app, black, till five seconds were over, 2026-12-25.)
    private var strays = (window: 0, tries: 0, at: -10.0)
    private func strayed(_ w: ServerWindow) {
        guard !quitting, !held, !following, let f = sys.frontApp(), f == own || f == leftTo || visible.keys.contains(where: { hosts[$0]?.pid == f }) else { return }
        if strays.window != w.number || sys.now() - strays.at > (f == leftTo ? 60 : 5) { strays = (w.number, 0, sys.now()) }
        guard strays.tries < 6 else { return }
        strays.tries += 1
        count("a window from under the page")
        if strays.tries == 1 { note("window \(w.number) of pid \(w.pid) (\(r(w.bounds))) came over what's shown: that in front again") }
        expects?(visible.keys.compactMap { hosts[$0]?.window } + [w.number])
        raiseShown(anyway: true)
        Task { await returning?.value; expectShown() }
        lookSoon()
    }
    private func letInFront(_ n: Int?) {
        guard n != letIn else { return }
        letIn = n
        others?(n)
    }

    // ---- its regular look ----
    func poll() {
        guard !quitting, !hidden else { return }
        for h in Array(hosts.values) where opening[h.id] == nil {
            if !sys.processRuns(pid: h.pid) { appQuit(h.pid) } else if h.looking == nil || h.looking?.isCancelled == true, isGone(h) { lost(h) }
        }
        // (Cut as it was placed, whatever kept the strip: at 1.5 s, then less often.)
        let away = desktopAway // (`putBack`)
        for (n, at) in deaf where !away && !following && !busy && sys.now() - at > 2 {
            deaf[n] = nil
            if let h = hosts.values.first(where: { $0.window == n }) { Task { await place(h) } }
        }
        for h in hosts.values where h.cut > 0 && h.cut < 8 && !away && !busy && !following && clear?() != false && sys.now() - h.cutAt > min(60, 1.4 * Double(h.cut * h.cut)) { Task { await place(h) } }
        // (Moved while Margin didn't listen, right after it was placed: said once, and never heard. Once for each place it stands at.)
        if !away, !following, !busy, !switching, !sys.buttonsDown {
            for h in visible.keys.compactMap({ hosts[$0] }) where sys.now() > h.quiet && (h.looking == nil || h.looking?.isCancelled == true) {
                guard let b = isOff(h) else { h.off = nil; continue }
                guard h.off != b, deaf[h.window] == nil else { continue }
                h.off = b
                putBack(h)
            }
        }
        pollSafari()
        keepsRecord()
        forgotten.removeAll { sys.bounds(window: $0) == nil }
        asksHere = asksHere.filter { sys.now() - $0.value < 10 }
        if !leaving.isEmpty { closeLeaving() }
        if !asleep.isEmpty { Task { await wake() } }
        look()
        stays?()
        refreshWindowControls?()
    }
    func nextPoll(links: Bool) -> Double? { shown != nil ? (letIn != nil ? 0.5 : 1.5) : links ? 2 : hosts.isEmpty ? nil : 5 }

    // ---- quitting ----
    var hasHosts: Bool { !hosts.isEmpty || !launched.isEmpty || safariStarting != nil || !browserStarts.isEmpty || launching > 0 }
    var needsQuitCleanup: Bool { hasHosts }
    var hasLeftSafariWindows: Bool { !leaving.isEmpty }
    var underWayLine: String? { held ? "a change of what's shown" : nil }
    func quitApps() -> [QuitApp] {
        var seen = Set<pid_t>()
        // (Pages are only counted by the prompt: their browser is no app of the person's to keep, 2026-12-18.)
        let held = hosts.values.filter { !$0.isPage }.sorted { $0.id.raw < $1.id.raw }.filter { seen.insert($0.pid).inserted }.map { QuitApp(app: $0.app, byMargin: $0.byMargin) }
        return held + windowless.filter { !seen.contains($0.pid) }.sorted { $0.bundleId < $1.bundleId }.map { QuitApp(app: $0, byMargin: true) }
    }
    // Apps Margin started that run on with their last window closed (Music, as it plays).
    private var windowless: [HostApp] {
        launched.values.filter { a in
            a.bundleId != options.safariBundle && !HostTarget.isItemBrowser(bundle: a.bundleId) && closing[a.bundleId] == nil && sys.processRuns(pid: a.pid) && !hosts.values.contains { $0.pid == a.pid }
        }
    }
    func quitAll(keeping: Set<pid_t> = [], alsoQuitting: [HostApp] = []) async {
        quitting = true
        freesOutsiders()
        letGo()
        wakeSleepers()
        for l in late.values { l.task?.cancel() }
        stays?()
        parking?.cancel()
        // (Before Margin's Desktop goes, and with it the windows on it, wherever macOS likes.)
        for h in hosts.values where !h.isPage && (!h.byMargin || keeping.contains(h.pid)) { goesHome(h.app, h.cameFrom, forGood: false) }
        // (A browser that runs on keeps its pages' windows: their title bars where the person can reach them.)
        for h in hosts.values where h.isPage && keeping.contains(h.pid) {
            guard let a = h.asked, isLifted(h, a), case let top = screenTop(placement(of: h).page) else { continue }
            _ = await h.ax.setFrame(pid: h.pid, window: h.window, CGRect(x: a.minX, y: top, width: a.width, height: a.maxY - top), size: true)
        }
        _ = await safariStarting?.value
        for s in browserStarts.values { _ = await s.value }
        while launching > 0 { await sys.sleep(0.005) }
        await closePrivates()
        let pages = Task { await closePages(keeping: keeping) }
        let browser = safari.map { run in Task { await quitSafari(run, keeping: keeping.contains(run.app.pid)) } }
        for h in hosts.values where !h.isPage {
            forget(h)
            if keeping.contains(h.pid) { _ = sys.launchDocked(bundleId: h.app.bundleId, arguments: [], hidden: false) } else if let was = h.original { _ = await h.ax.setFrame(pid: h.pid, window: h.window, onScreen(was), size: h.resizable) }
            // (Hidden by Margin as something else was shown: seen again.)
            if keeping.contains(h.pid) || !h.byMargin { _ = await h.ax.setHidden(false, for: h.app) }
        }
        for a in windowless where keeping.contains(a.pid) { _ = sys.launchDocked(bundleId: a.bundleId, arguments: [], hidden: false) } // (its Dock icon)
        let mine = launched.values.filter { !keeping.contains($0.pid) && $0.pid != safari?.app.pid && sys.processRuns(pid: $0.pid) }
        for a in alsoQuitting { _ = sys.terminate(pid: a.pid) }
        // (Each by the queue that knows its windows: one that's hidden lists none but the front one.)
        func asking(_ a: HostApp) async -> Bool? { // (nil: stuck, it doesn't say)
            let h = hosts.values.first { $0.pid == a.pid }
            return await (h?.ax ?? sys.accessibility()).asking(pid: a.pid, window: h?.window ?? HostAX.anyWindow)
        }
        func asks(_ a: HostApp) async -> Bool { await asking(a) == true }
        let t0 = sys.now(), ends = mine.map { a in
            Task {
                if HostTarget.isItemBrowser(bundle: a.bundleId) { await pages.value } // (else it opens them again at its next start)
                return (a, await quits(a.pid, within: 3) { await asks(a) })
            }
        }
        for e in ends {
            let (a, gone) = await e.value, ax = sys.accessibility()
            guard !gone else { continue }
            note("quit: \(a.bundleId) runs on after \(ms(t0)) ms")
            // (Asking nothing, it lives on in the menu bar: HostsMachine answers "canceled", and its window stood on the person's
            // Desktop from then on. So its windows are closed, as by their own red buttons; one can ask something then.)
            if await asking(a) == false {
                var closed = 0
                for w in sys.serverWindows(pid: a.pid) ?? [] where w.isWindow { if await ax.close(pid: a.pid, window: w.number) == .success { closed += 1 } }
                if closed > 0 { note("quit: \(a.bundleId): asks nothing: \(closed) of its windows closed"); await sys.sleep(0.3) }
            }
            // (Its question seen: hidden, and with no Dock icon, nobody would find it.)
            if await asks(a) { _ = await ax.setHidden(false, for: a); _ = await ax.frontmost(pid: a.pid) { true } }
        }
        await browser?.value
        for a in launched.values where !sys.processRuns(pid: a.pid) { launched[a.pid] = nil }
        letGoOfDesktop() // (what runs on)
        for pid in keeping { launched[pid] = nil }
        saveMarker(quitAsked: true)
    }
    // (`quitAsked`: at the quit, the person's own given back by then. `cutShort`: not all of them, the quit given up waiting for:
    // what's left was asked all the same, so the next start opens no window for it, as it does after an end without a quit.)
    func saveMarker(quitAsked: Bool = false, cutShort: Bool = false) {
        guard let marker else { return }
        let apps = launched.values.sorted { $0.pid < $1.pid }.map { HostMarker.App(pid: $0.pid, bundleId: $0.bundleId, launchedAt: $0.launchedAt, quitAsked: quitAsked ? true : nil) }
        let theirs = quitAsked && !cutShort ? [] : hosts.values.filter { !$0.byMargin && !$0.isPage }.sorted { $0.pid < $1.pid }.map { h in
            HostMarker.Window(number: h.window, pid: h.pid, appLaunchedAt: h.app.launchedAt, bundleId: h.app.bundleId, personApp: true, frame: h.original, originalSpace: h.cameFrom, resizable: h.resizable)
        }
        guard !apps.isEmpty || !theirs.isEmpty else { recorded = []; try? FileManager.default.removeItem(at: marker); return }
        recorded = quitAsked ? [] : pagesNow
        _ = HostMarker(pid: own, apps: apps, windows: theirs, pages: recorded.isEmpty ? nil : recorded, backAt: tookBackAt).write(marker)
    }
    // Its pages' windows, for the next Margin should this one end without its quit. (Not one with its browser's toolbar in for a
    // moment: its next pick makes a window round its page anew.)
    private var recorded: [HostMarker.Page] = []
    private var tookBackAt: Double?
    var openItems: ((HostID) -> [String])? // the items open in a page's window
    private var pagesNow: [HostMarker.Page] {
        hosts.values.filter { $0.isPage && lent?.id != $0.id }.sorted { $0.window < $1.window }.compactMap { h in
            guard let copy = h.copy, let at = h.target.copyWindow else { return nil }
            return HostMarker.Page(number: h.window, pid: h.pid, browser: h.target.itemPage?.browser, profile: at.profile, item: h.target.itemPage?.item, role: at.role.description, copy: copy, top: h.popupTop ?? h.top, items: (openItems?(h.id) ?? back.first { $0.number == h.window }?.items ?? []).sorted())
        }
    }
    func keepsRecord() { if marker != nil, !quitting, closing.isEmpty, recorded != pagesNow { saveMarker() } }

    // What a Margin that ended without its quit left is taken back, nothing of it lost: the apps it had started are Margin's still,
    // out of sight until they're picked, and its pages stay in the windows they're in (`takesBack`). Asked to quit, as they were
    // before 2026-12-28, they took a half-written form or a running command with them. The person's own that it had taken in get
    // back what they had.
    func recover() async {
        guard let marker, let left = HostMarker.read(marker) else { return }
        guard left.pid == own || !sys.processRuns(pid: left.pid) else { return }
        leftOver = left.pids
        leftWindows = Set(left.pids.flatMap { sys.serverWindows(pid: $0) ?? [] }.map(\.number))
        let back = left.isTakenBack()
        for w in left.windows where w.personApp == true {
            guard let bundle = w.bundleId, closing[bundle] == nil, case let app = HostApp(pid: w.pid, bundleId: bundle, launchedAt: w.appLaunchedAt), app.identifies(sys.app(pid: w.pid)) else { continue }
            note("\(bundle): the person's, taken in by a Margin that ended: as it was")
            closing[bundle] = Task {
                await givesBack(app, sys.accessibility(), w.number, to: w.frame, sized: w.resizable != false, from: w.originalSpace).value
                free(app) // (Margin's Desktop gone and its own with it: `goesHome` had none to put it on)
                closing[bundle] = nil
                if closing.isEmpty { saveMarker() }
            }
        }
        for a in left.apps {
            let app = HostApp(pid: a.pid, bundleId: a.bundleId, launchedAt: a.launchedAt)
            guard app.identifies(sys.app(pid: a.pid)) else { continue }
            // (Asked as that Margin quit, and still here: it lives on in the menu bar, or waits for an answer. It's still one
            // Margin started, to be shown again: else its row said it's open outside Margin, for good.)
            if a.quitAsked == true { note("\(a.bundleId): ran on after the last Margin's quit: Margin's still"); launched[a.pid] = app; continue }
            if back {
                note("\(a.bundleId): left by a Margin that ended: taken back")
                (launched[a.pid], tookBackAt) = (app, Date().timeIntervalSince1970)
                // (Its window would lie over Margin's. A browser's are known, and stay under it.)
                if a.bundleId != options.safariBundle, !HostTarget.isItemBrowser(bundle: a.bundleId) { goesUnder(app) }
                continue
            }
            note("\(a.bundleId): left by a Margin that ended soon after it took it back: quit")
            // (Picked meanwhile, it's waited for and started again.)
            closing[a.bundleId] = Task {
                if await !quits(a.pid, within: options.quitWait), app.identifies(sys.app(pid: a.pid)) { launched[a.pid] = app }
                closing[a.bundleId] = nil
                if closing.isEmpty { saveMarker() }
            }
        }
        if back { takesBack((left.pages ?? []).filter { launched[$0.pid] != nil }) }
        // (Its Safari is waited for, and the record stays so long: what looks at Safari as Margin starts took it for the person's,
        // and a message to one that's going has macOS start another, `SafariDispatch`.)
        await closing[options.safariBundle]?.value
        if closing.isEmpty { saveMarker() }
    }
    private func goesUnder(_ app: HostApp) {
        closing[app.bundleId] = Task {
            _ = await sys.accessibility().setHidden(true, for: app)
            closing[app.bundleId] = nil
            if closing.isEmpty { saveMarker() }
        }
    }
    // What the last Margin left, by its record: not the person's on Margin's Desktop (OwnDesktop `held`).
    private(set) var leftOver: Set<pid_t> = []
    private(set) var leftWindows: Set<Int> = [] // ...the windows those had then
    func recovered() async { await recovery?.value }

    // ---- reads ----
    func isHosted(_ id: HostID) -> Bool { hosts[id] != nil }
    var shownWindow: Int? { shown.flatMap { hosts[$0]?.window } }
    func window(of id: HostID) -> Int? { hosts[id]?.window }
    func target(ofWindow number: Int) -> HostTarget? { hosts.values.first { $0.window == number }?.target }
    // (A window of an app's own there, over another's pane even: that app's.)
    func visibleHost(at point: CGPoint) -> HostID? {
        if visible.count > 1, let w = ownAt(point), let h = pane(of: w.number, w.pid) { pressedOwn = (h.id, sys.now()); return h.id }
        return visible.filter { ($0.value.rect ?? placement.page).contains(point) }.max { $0.value.z < $1.value.z }?.key
    }
    // A window of a shown app's own, the front one at a point.
    private func ownAt(_ p: CGPoint) -> ServerWindow? {
        guard !seconds.isEmpty, let w = sys.onScreenWindows()?.first(where: { $0.isWindow && $0.pid != own && $0.bounds.contains(p) }) else { return nil }
        return seconds.contains(w.number) ? w : nil
    }
    func showsAlone(_ id: HostID) -> Bool { !visible.contains { $0.key != id || $0.value.rect != nil } && hosts[id].map(filmed) != true } // (at its film: its row goes there)
    func minimum(of id: HostID) -> CGSize? { hosts[id]?.floor }
    // (None where a window can lie under another's: its pane then goes as small as any, and the arrow that opens it to fit its
    // app is its minimum's.)
    // (With another display beside Margin's: as much of a pane at that edge as keeps its window on this one, `inside`.)
    func floor(of id: HostID) -> CGSize? {
        guard sys.frontsAtOnce else { return hosts[id]?.floor }
        guard beyond.right || beyond.below, let h = hosts[id], let f = h.floor, visible.count > 1, visible[id] != nil else { return nil }
        let page = placement.page, pane = h.rect ?? page, d = placement.display
        func least(_ on: Bool, _ last: Bool, _ size: CGFloat, _ past: CGFloat) -> CGFloat { on && last && size > 0 ? max(0, (size * part).rounded(.up) + 12 - past) : 0 }
        let its = CGSize(width: least(beyond.right, pane.maxX > page.maxX - 2, f.width, d.maxX - pane.maxX), height: least(beyond.below, pane.maxY > page.maxY - 2, f.height, d.maxY - pane.maxY))
        return its == .zero ? nil : its
    }
    var knownAppMinimums: [String: CGSize] { Dictionary(hosts.values.compactMap { h in h.floor.map { (h.app.bundleId, $0) } }, uniquingKeysWith: { a, _ in a }) }
    func hostingSpace(ofWindow number: Int, allowDesktop: Bool) -> UInt64? { 1 }
    func launchedPid(bundleId: String) -> pid_t? { launched.values.first { $0.bundleId == bundleId && sys.processRuns(pid: $0.pid) }?.pid }
    // (LaunchServices' list missed a Safari at one look while its process ran on, 2026-11-25: Margin's own by its process.)
    func appRuns(bundleId: String) -> Bool? { launchedPid(bundleId: bundleId) != nil || sys.running(bundleId: bundleId).contains { sys.processRuns(pid: $0.pid) } }
    // (An app's, its buttons painted out in its own colours; a web page's are above it, under Margin's toolbar.)
    func windowedAppPID(_ number: Int) -> pid_t? { hosts.values.first { $0.window == number && !$0.isPage }?.pid }
    // Whose buttons are Margin's to paint out: an app's, and a page's where its title bar is in view.
    func buttonsPid(_ number: Int) -> pid_t? {
        guard let h = hosts.values.first(where: { $0.window == number }) else { return nil }
        return h.isPage && (titleInView(number) == nil || AppColorFill.available) ? nil : h.pid
    }
    // Read before the window is first seen.
    func readButtons(_ h: Host) async {
        guard !h.buttonsKnown, buttonsPid(h.window) != nil, let size = sys.bounds(window: h.window)?.size, let listed = await h.ax.titleButtons(pid: h.pid, window: h.window) else { return }
        h.buttonsKnown = !listed.isEmpty
        buttonsRead?(h.window, h.pid, listed, size)
    }
    // A window that stays where Margin put it, whatever is pulled at in it (StayPut.swift): an app's (a page's has nothing in
    // view that moves it).
    func staysPut(_ number: Int) -> (pid: pid_t, app: String, asked: CGRect?, sizes: Bool, asks: Bool, page: Bool)? {
        guard let h = hosts.values.first(where: { $0.window == number }) else { return nil }
        return h.isCopys ? (h.pid, h.app.bundleId, h.asked, true, false, true) : (h.pid, h.app.bundleId, h.asked, h.resizable, !h.web, false)
    }
    func sizesItself(_ number: Int) -> Bool { hosts.values.first { $0.window == number }.map { $0.sizing > sys.now() } ?? false }
    // Every app Margin has or is starting: one of them in front is Margin in front.
    var pageRadius: () -> CGFloat = { 0 } // the page area's lower corners, as Margin's theme draws them
    var cardRoom: (CGFloat) -> CGFloat = { $0 } // how much of a preview's card window's title bar lies above the card, under Margin's own
    var itemIn: ((HostID) -> String?)? // the item a page's window shows now (its tab in front)
    var askedFor: () -> Set<String> = { [] } // the items picked, not shown yet
    var itemOpen: (String) -> Bool = { _ in true } // a page of it is open
    // An app to be shown by itself: its row was closed and it asks something, or its window comes after all. `late`: long after
    // its row was left to rest, so only where the page is still the empty one that left (false: it isn't).
    var comesBack: ((_ bundle: String, _ late: Bool) async -> Bool)?
    var onTurn: ((HostID) -> Void)? // ⌘` to another page of a split: its pane the focused one
    var inUse: (() -> Bool)? // the Margin window all this is shown in is the one in use
    var turnsTo: ((HostID) -> Void)? // ⌘` came to nothing new: on to this pane
    var turnsOut: (() -> Bool)? // past the last one: the next Margin window in front (false: there's none)
    var expects: (([Int]) -> Void)? // the windows about to be brought in front (their buttons covered first)
    var coming: ((Coming) -> Void)?
    var restack: (() -> Void)? // Margin's base over everything it holds again
    var repiled: (() -> Void)? // a split's windows ordered among themselves: what lies between them (`MarginWindowController.orderPlates`) again
    var opened: (() -> Void)? // an app's first window here is in
    var clear: (() -> Bool)? // the Dock out of the way (DesktopLook)
    var buttonsRead: ((Int, pid_t, [CGRect], CGSize) -> Void)?
    var going: (([(window: Int, frame: CGRect)]) -> Void)? // a drag's step: every window about to be asked for
    var moving: ((Int, CGRect) -> Void)?, moved: ((Int) -> Void)? // a window in view is about to be put somewhere; it was
    var boundsChanged: ((Int) -> Void)? // ...isn't where it was
    // Its page covered by a plain colour while its window is made again, all of it or only so much at its top right; nil: no more.
    var covers: ((Int, NSColor?, CGSize?) -> Void)?
    var widens: (([String: CGSize]) -> Void)? // the item whose window has its browser's toolbar in it, and the least it takes then (none: no more)
    var coverTurn = 0, coverColor: NSColor?, redrawn: Task<Void, Never>? // (its page drawn in the window just made)
    var readsButtons: ((Int) -> Void)? // ...may have its buttons elsewhere
    var stays: (() -> Void)? // Stage Manager (StageStay)
    var ownDesktop: (() -> UInt64)?, homeDesktop: (() -> UInt64)? // Margin's own Desktop (0: none), and the one before it
    // Its windows on Margin's own Desktop, whichever is shown as they come.
    // (Said again while it starts: asked as soon as its process was there, macOS didn't know it yet, and Safari's first window
    // came up on the person's Desktop if they had gone there meanwhile, 2026-12-23.)
    func staysHere(_ app: HostApp) {
        // (Not while it's to be on every one, `beside`: this took that off it again. `StageStay` puts it here after.)
        let first = desk
        func say() { if !beside.contains(app.pid), !(roams && app.pid == safari?.app.pid), case let space = home(of: app.pid, else: first), space != 0 { _ = sys.assign(app, to: space) } }
        say()
        Task {
            for wait in [0.05, 0.05, 0.1, 0.2, 0.4, 0.7, 1.5, 3] {
                await sys.sleep(wait)
                guard !quitting, launched[app.pid]?.identifies(app) == true || pids.contains(app.pid) else { return }
                say()
            }
        }
    }
    // It's there now: the ones started before it too. (Safari is, as Margin opens: a window it was making as the person went
    // to another Desktop came up on that one, Safari was made the active app there, and Margin put its own page in front of
    // it again: nobody got away from Margin, 2026-12-23.)
    // (All it holds: Margin's last window closed, its Desktop went, and the next one is another.)
    func stayHere() { for app in apps { staysHere(app) } }
    // Margin's Desktop is gone: on whichever is shown as they come, as any app's.
    func letGoOfDesktop() { for app in apps { _ = sys.assign(app, to: 0) } }
    // A person's app back where it came from: its Desktop if that's still there, else the one the person was on last. Then on
    // none in particular (0). (Margin's own Desktop gone already: its windows are wherever macOS put them.)
    // (Not `forGood`: the caller's to `free` it, if this says so.)
    @discardableResult private func goesHome(_ app: HostApp, _ from: UInt64?, forGood: Bool = true) -> Bool {
        let own = ownDesktop?() ?? 0
        let to = [from, own == 0 ? nil : homeDesktop?()].compactMap { $0 }.first { $0 != 0 && !isOwn($0) && sys.spaceExists($0) != false && sys.spaceType($0) == ManagedSpace.desktopType }
        if let to { _ = sys.assign(app, to: to) }
        guard to != nil || own != 0 else { return false }
        if forGood { Task { await sys.sleep(0.3); free(app) } }
        return true
    }
    private func free(_ app: HostApp) { if !pids.contains(app.pid) { _ = sys.assign(app, to: 0) } }
    private var apps: [HostApp] {
        var seen = Set<pid_t>()
        return (hosts.values.map(\.app) + launched.values + (safari.map { [$0.app] } ?? [])).filter { seen.insert($0.pid).inserted }
    }
    // Another Desktop shown than Margin's. (On every Desktop, by the person's own choice in the Dock: never.)
    var desktopAway: Bool { isAway(marginWindow) }
    private func isAway(_ window: Int) -> Bool {
        guard let its = sys.spaces(window: window), let first = its.first, let shown = sys.currentSpace(onDisplayOf: first) else { return false }
        return !its.contains(shown)
    }
    var hasWindow: ((pid_t) -> Void)?
    var pids: Set<pid_t> { Set(hosts.values.map(\.pid) + (safari.map { [$0.app.pid] } ?? [])).union(starting.keys) }
    var itsApps: Set<pid_t> { pids.union(launched.keys).union(leftOver) } // (with those that have no window here, or none any more)
    // What Margin's base stays over: every window it holds, the ones on their way out or opened only to wake a profile, and
    // any other of its Safari's.
    var heldWindows: [Int] { hosts.values.map(\.window) + leaving.compactMap(\.window) + (woken?.windows.map(\.number) ?? []) + (safari?.others ?? []) + popupsAway + forgotten + hosts.values.flatMap(\.over) }
    func readShown() -> String {
        let c = counts.sorted { $0.key < $1.key }.map { "\($0.key) \($0.value)" }.joined(separator: ", ")
        let its = visible.keys.compactMap { hosts[$0] }.map { "\($0.window) \($0.id) in \(r($0.asked)), at \(r(sys.bounds(window: $0.window)))" }.joined(separator: "; ")
        return "\(shown.map { "\($0) \(r(shownWindow.flatMap { sys.bounds(window: $0) }))" } ?? "nothing"), panes [\(its)], order \(order()), Margin \(marginWindow), page \(r(placement.page)), \(hosts.count) held; \(c)"
    }

    // ---- an app's other windows ----
    func keyWindow(pid: pid_t) async -> KeyWindow {
        guard let any = hosts.values.first(where: { $0.pid == pid }), let n = await any.ax.focusedWindow(pid: pid) else { return .unread }
        return hosts.values.first { $0.pid == pid && $0.window == n }.map { .hosted($0.id) } ?? .other(n)
    }
    func closeOther(pid: pid_t, window: Int) async -> Bool {
        guard let h = hosts.values.first(where: { $0.pid == pid }), !hosts.values.contains(where: { $0.window == window }) else { return false }
        return await h.ax.close(pid: pid, window: window) == .success
    }
    // (⌘M: behind what's shown, there again with ⌘` or its item's next pick. Minimized for real it went where nobody finds
    // it here, the Dock hidden and Stage Manager's strip under Margin, and Stage Manager put another app in front.)
    func minimizeOther(pid: pid_t, window: Int) async -> Bool {
        guard let h = hosts.values.filter({ $0.pid == pid && visible[$0.id] != nil && $0.window != window }).max(by: { ($0.id == shown ? 1 : 0) < ($1.id == shown ? 1 : 0) }) else { return false }
        await raise(pid, h.window, h.ax)
        return true
    }
    func makeMarginFront(window: Int) -> Bool { Task { await keysHome() }; return true }

    // A press in a hosted window: what it does there can size it, move it, or put its buttons elsewhere (a toolbar shown or
    // hidden).
    func windowPressed(_ window: Int) {
        guard let h = hosts.values.first(where: { $0.window == window }), h.phase == .shown else { return }
        if !h.isCopys { minds(h, for: 0.6) }
        pressed?.cancel()
        // (Nothing says that a popover opened, a page's own among them.)
        pressed = Task {
            // (Its buttons right away as well: a toolbar it puts in has them at a new place at once.)
            for (n, wait) in [0.02, 0.025, 0.035, 0.04, 0.13, 0.15, 0.3, 0.4].enumerated() {
                if h.isPage, n < 3 { continue }
                await sys.sleep(h.isPage && n == 3 ? 0.12 : wait)
                if Task.isCancelled { return }
                if !h.isPage { readsButtons?(window) }
                if n > 2 { look() }
            }
        }
    }
    private var pressed: Task<Void, Never>?
}
