// The hosted parts joined (HostedSession.swift, ShellHostedGlue.swift), part of tests.swift's run: the library
// (margin-core's, its files in a temporary folder, the session its requests' sink) and the real host engine on the stand-in window
// manager (host-tests.swift FakeHostWorld), with a stand-in Margin window and stand-in Safari copies. What follows:
// a library request becomes the engine's open or show and the copy's hostShow; two web items of one profile are a
// tab switch only; a palette pick is an item added and opened; Safari picked is a web item, Chrome nothing; closing;
// what the UI draws (open items as the window's tabs, the one shown in front); the page area from Margin's own layout,
// the loading animation, Margin's window back into full screen with what it showed; the
// shell with hosting on: no slot, no opening of the browser, no overlay path.
import AppKit
import Foundation

final class FakeHostedWindow: HostedWindow {
    var pageAreaWhyNot: String { "fake" }
    var fullScreenState: String { "fake" }
    var layoutMode: String? { isFullScreen ? "fullscreen" : "windowed" }
    let id: Int
    let number: Int
    var isFullScreen = true // (always, while hosting is on)
    var hosting = false
    var pushed: [String] = []
    var hostings: [Bool] = []
    var fullScreenAsks = 0
    var goesFullScreen = true
    // The theme's layout at the window's whole width: Arcadia's in full screen, its sidebar 260 pt, the page card 8 pt from the other edges.
    var layout = PageLayout(left: 260, top: 8, right: 8, bottom: 8, radius: 6, radii: [6, 6, 6, 6], width: 1512, height: 949, mode: "fullscreen")
    init(id: Int, number: Int) { self.id = id; self.number = number }
    func toFullScreen() { fullScreenAsks += 1; if goesFullScreen { isFullScreen = true } }
    func setHosting(_ on: Bool) {
        guard on != hosting else { return }
        hosting = on
        hostings.append(on)
        if !on { hosted = nil; loading = nil; showing = nil }
        if on { onHosting?() }
    }
    var hosted: Int?
    var hosteds: [Int?] = [] // each setHosted, in order
    func setHosted(_ number: Int?) { guard number != hosted else { return }; hosted = number; hosteds.append(number); onSaid?("setHosted") }
    var closedHoles: [Int] = [] // each closeHole(of:), in order
    func closeHole(of number: Int) { closedHoles.append(number); onSaid?("closeHole") }
    var onSaid: ((String) -> Void)? // (setHosted, closeHole, setVisibleHosts, setShowing and setPanesCover, as each is said)
    var tiles: [Bool] = [] // what the engine said of the hosted window's tile, in order
    func setHostedTile(_ on: Bool) { tiles.append(on) }
    // Its page's layout pushes (core page/drawn.rs): the last one given, and the last one its page said it drew.
    var layoutSent = 0, layoutDrawnUpTo = 0
    func layoutMark() -> Int? { layoutSent > layoutDrawnUpTo ? layoutSent : nil }
    func drawnThrough(_ mark: Int) -> Bool { layoutDrawnUpTo >= mark }
    var showing: String?
    var showings: [String?] = [] // each setShowing, in order
    var slowShowings: [String] = [] // those said to take a while (the last item at launch: the loader at once)
    var showingApps: [String?] = [] // the app each setShowing named for the loader's icon, in order
    var elsewhere: String? // its card's name (HostedSession `elsewhere`)
    var elsewhereApp: String?
    var elsewherePicture: String?
    var elsewhereClears: [Bool] = [] // each card cleared, whether it hosted by then (never its launcher in between)
    func setElsewhere(_ label: String?, app: String?, picture: String?) {
        if label == nil, elsewhere != nil { elsewhereClears.append(hosting) }
        elsewhere = label; elsewhereApp = app; elsewherePicture = picture
    }
    var onHosting: (() -> Void)? // called as it's told to host (a test closes it then)
    var stuck: String? // what the start screen says is wrong now (HostedSession `holdStartup`)
    var stucks: [String?] = [] // each setStartupStuck, in order
    func setStartupStuck(_ why: String?) { stuck = why; stucks.append(why) }
    var copySlows: [Bool] = [] // each setCopySlow, in order
    func setCopySlow(_ on: Bool) { copySlows.append(on) }
    var paces: [ShowPace] = [] // each item's pace as it's said (setShowing with a name)
    func setShowing(_ label: String?, app: String?, pace: ShowPace) { if label != nil { paces.append(pace) }; showingPace = pace; guard label != showing else { return }; showing = label; showings.append(label); showingApps.append(app); if pace == .slow, let label { slowShowings.append(label) }; onSaid?("setShowing") }
    var showingPace = ShowPace.usual
    var moves = 0 // hostedMoved: the hosted window's bounds read again
    func hostedMoved() { moves += 1 }
    var followingPage = false // followsPage: the hosted window follows a drag live
    func followsPage(_ on: Bool) { followingPage = on }
    var minimums: [CGFloat?] = [] // each setPageMinimum (the one shown's own minimum width), in order
    func setPageMinimum(_ width: CGFloat?) { minimums.append(width) }
    var yields: [Int?] = [] // each yield(to:), in order
    func yield(to number: Int?) { yields.append(number) }
    var frontReads: [HostEngine.FrontRead] = [] // each frontRead, in order
    func frontRead(_ read: HostEngine.FrontRead) { frontReads.append(read) }
    var loading: String?
    var loadings: [String?] = [] // each setLoading, in order
    var loadingApps: [String?] = [] // the app each setLoading named for the loader's icon, in order
    func setLoading(_ label: String?, app: String?) { guard label != loading else { return }; loading = label; loadings.append(label); loadingApps.append(app); onSaid?("setLoading") }
    var remeasures = 0
    func remeasure() { remeasures += 1 }
    var loadingTabs: [Int] = []
    var loadingTabsSaid: [[Int]] = [] // each setLoadingTabs, in order
    func setLoadingTabs(_ numbers: [Int]) { guard numbers != loadingTabs else { return }; loadingTabs = numbers; loadingTabsSaid.append(numbers) }
    var covering: Int?
    var covers: [Int?] = []
    func cover(_ number: Int?) { guard number != covering else { return }; covering = number; covers.append(number) }
    // (As the real one: the page area from its own layout, while hosting in full screen.)
    var hostedPlacement: HostPlacement? {
        guard hosting, isFullScreen, let page = MarginWindowGeometry.pageRect(layout: layout, content: FakeHostWorld.display) else { return nil }
        return HostPlacement(page: page, area: FakeHostWorld.display)
    }
    // (Its launcher's layout, not hosting: the same rect while the sidebar's docked in both.)
    var idleLayout: PageLayout?
    var idlePlacement: HostPlacement? {
        guard isFullScreen, let page = MarginWindowGeometry.pageRect(layout: idleLayout ?? layout, content: FakeHostWorld.display) else { return nil }
        return HostPlacement(page: page, area: FakeHostWorld.display)
    }
    func push(_ json: String) { pushed.append(json) }
    var cardRect: CGRect? // where its page draws the preview card page (the theme's <m-preview-page>), nil: none
    // A split as its page lays it out (docs/PEEK-SPLIT.md §4): `splitShown` says which (its id, items in order, stacked or
    // not, ratios; a test sets it as the page would for the item in front), laid out in the page area with an 8 pt gap.
    var splitShown: (() -> (id: String, items: [String], vertical: Bool, ratios: [CGFloat])?)?
    var stackedGap: CGFloat = 8 // (stacked: the real page's band above a Safari pane is 52 pt, `SAFARI_TOOLBAR`)
    var paneLayout: (split: String, panes: [PagePane])? {
        guard hosting, let s = splitShown?(), let page = hostedPlacement?.page, s.items.count >= 2 else { return nil }
        let gap: CGFloat = s.vertical ? stackedGap : 8, n = CGFloat(s.items.count)
        let room = (s.vertical ? page.height : page.width) - gap * (n - 1)
        let sum = s.ratios.count == s.items.count ? s.ratios.reduce(0, +) : n
        var at = s.vertical ? page.minY : page.minX
        let panes = s.items.enumerated().map { i, item -> PagePane in
            let size = (room * (s.ratios.count == s.items.count ? s.ratios[i] : 1) / sum).rounded()
            defer { at += size + gap }
            return PagePane(item: item, rect: s.vertical ? CGRect(x: page.minX, y: at, width: page.width, height: size) : CGRect(x: at, y: page.minY, width: size, height: page.height))
        }
        return (s.id, paneRectsAs?(panes) ?? panes)
    }
    var paneRectsAs: (([PagePane]) -> [PagePane])? // (the page's rects changed, as a page that laid a pane past its area)
    var paneLoadingsSaid: [(item: String?, label: String?, app: String?)] = [] // each setPaneLoading, in order
    var onPaneLoading: (() -> Void)? // (as each is said)
    func setPaneLoading(_ item: String?, label: String?, app: String?) { paneLoadingsSaid.append((item, label, app)); onPaneLoading?() }
    var paneMinimumsSaid: [[String: CGSize]] = [] // each setPaneMinimums, in order
    var paneFloorsSaid: [[String: CGSize]] = [] // each setPaneFloors, in order
    func setPaneMinimums(_ minimums: [String: CGSize]) { paneMinimumsSaid.append(minimums) }
    func setPaneFloors(_ floors: [String: CGSize]) { paneFloorsSaid.append(floors) }
    var panesUnopenedSaid: [[String]] = [] // each setPanesUnopened, in order
    func setPanesUnopened(_ items: [String]) { panesUnopenedSaid.append(items) }
    var panesCoverSaid: [String] = [] // each setPanesCover (the session's list as JSON; "[]": over), in order
    func setPanesCover(_ json: String) { panesCoverSaid.append(json); onSaid?("setPanesCover") }
    var chromeSaid: [(item: String, json: String?)] = [] // each setChrome, in order
    func setChrome(item: String, _ json: String?) { chromeSaid.append((item, json)) }
    var keysSaid: [(keys: [String]?, app: String?)] = [] // each setKeysHeld, in order
    func setKeysHeld(_ keys: [String]?, app: String?) { keysSaid.append((keys, app)) }
    var appMinimums: [String: CGSize] = [:] // setAppMinimums: every app's known minimum, as the page names them
    func setAppMinimums(_ minimums: [String: CGSize]) { appMinimums = minimums }
    var visibleSaid: [[HostShownWindow]] = [] // each setVisibleHosts, in order
    func setVisibleHosts(_ list: [HostShownWindow]) { visibleSaid.append(list); onSaid?("setVisibleHosts") }
    var marginPage: String? // Margin's own page in its page area (setMarginPage)
    var marginPages: [String?] = [] // each setMarginPage, in order
    func setMarginPage(_ page: String?) { guard page != marginPage else { return }; marginPage = page; marginPages.append(page) }
}

final class FakeHostedLinks: HostedLinks {
    var profiles: [String] = []
    var asked: [(profile: String, type: String, payload: JSONObject)] = []
    var nextWindow = 90, nextTab = 500
    var onNewWindow: ((Int, JSONObject) -> Void)? // the copy's id for the window it makes, and what it was asked
    var onSetWindowState: ((Int, Bool) -> Void)? // the copy's id, full screen or not
    var onFocusWindow: ((Int) -> Void)? // the copy's id of a window brought in front by Safari (hostFocusWindow)
    var onCloseWindow: ((Int) -> Void)?
    var onHostShow: (() -> Void)? // (as the copy is asked for an item's tab)
    var showAnswer: ((JSONObject) async -> String?)? // (a hostShow answered with this error; nil: as usual)
    var refuse: Set<String> = []
    // A copy not in charge (Safari running an older copy of Margin beside a newer one): this many newWindow asks answered
    // `stale`, the newer copy's link replacing it as it answers (a new epoch).
    var staleNewWindows = 0
    var staleReplaces = true // (false: the stale copy's link isn't replaced as it answers; the test replaces it later)
    func safariProfiles() -> [String] { profiles }
    var menuOpens: [String] = [] // profiles woken through Safari's menu
    var wakes: Set<String> = [] // profiles that link when woken
    var windowsOf: [String: [Int]] = [:]
    var onMenuOpen: ((String) -> Void)? // (the window Safari's menu opens, in the stand-in world)
    var notInMenu: Set<String> = [] // profiles Safari's menu has no item for (their names unknown to Margin)
    var deferMenuAnswer: ((@escaping @MainActor (Bool) -> Void) -> Void)?
    func openProfileWindow(_ profile: String, pressed: @escaping @MainActor (Bool) -> Void) -> Bool {
        menuOpens.append(profile)
        let has = !notInMenu.contains(profile)
        if let deferMenuAnswer { deferMenuAnswer(pressed) }
        else { DispatchQueue.main.async { MainActor.assumeIsolated { pressed(has) } } }
        guard has else { return true }
        onMenuOpen?(profile)
        if wakes.contains(profile) { profiles.append(profile); windowsOf[profile, default: []].append(77) }
        return true
    }
    func windowIds(of profile: String) -> [Int] { windowsOf[profile] ?? [] }
    var restored: [String: [Int]] = [:]
    var epochs: [String: String] = [:]
    func restoredWindowIds(of profile: String) -> [Int]? { profiles.contains(profile) ? (restored[profile] ?? []) : nil }
    func linkEpoch(of profile: String) -> String? { profiles.contains(profile) ? (epochs[profile] ?? "e1") : nil }
    var picture: String? // the copy's answer to hostPicture
    var pictureDelay = 0.0 // ...this long after it's asked
    func request(profile: String, _ type: String, _ payload: JSONObject) async -> (result: JSONObject?, error: String?) {
        asked.append((profile, type, payload))
        guard profiles.contains(profile) else { return (nil, "not linked") }
        if refuse.contains(type) { return (nil, "refused") }
        switch type {
        case "newWindow":
            if staleNewWindows > 0 {
                staleNewWindows -= 1
                if staleReplaces { epochs[profile] = "e\(asked.count + 1)" }
                return (nil, "a newer copy of Margin is running")
            }
            onNewWindow?(nextWindow, payload)
            nextWindow += 1
            return (["windowId": nextWindow - 1, "state": "normal"], nil)
        case "setWindowState":
            guard let id = int(payload["windowId"]) else { return (nil, "no window") }
            onSetWindowState?(id, payload["state"] as? String == "fullscreen")
            return (["windowId": id, "state": payload["state"] ?? "", "landedAt": 1], nil)
        case "closeWindow":
            if let id = int(payload["windowId"]) { onCloseWindow?(id) }
            return ([:], nil)
        case "hostFocusWindow":
            guard let id = int(payload["windowId"]) else { return (nil, "no window") }
            onFocusWindow?(id)
            return (["windowId": id, "focused": true], nil)
        case "hostPicture":
            if pictureDelay > 0 { try? await Task.sleep(for: .seconds(pictureDelay)) }
            return (["data": picture ?? NSNull()], nil)
        case "hostShow":
            onHostShow?()
            if let answer = showAnswer, let error = await answer(payload) { return (nil, error) }
            nextTab += 1
            return (["tabId": nextTab - 1, "created": true], nil)
        case "hostPromotePeek":
            return (["ok": true, "tabId": nextTab - 1, "moved": true], nil)
        default:
            return ([:], nil)
        }
    }
    func types(since: Int = 0) -> [String] { asked.dropFirst(since).map(\.type) }
    // A copy that reads a hostShow but never answers it (docs/LINK-RESILIENCE.md §1): held until the session cancels it,
    // `onHold` told as it's held; what was cancelled, by the ask's command id.
    var holdShows = false
    var onHold: (() -> Void)?
    private(set) var cancelled: [UInt64] = []
    private var held: [UInt64: CheckedContinuation<(result: JSONObject?, error: String?), Never>] = [:]
    func request(profile: String, _ type: String, _ payload: JSONObject, asked: UInt64?) async -> (result: JSONObject?, error: String?) {
        guard holdShows, type == "hostShow", let asked else { return await request(profile: profile, type, payload) }
        self.asked.append((profile, type, payload))
        return await withCheckedContinuation { k in
            held[asked] = k
            onHold?()
        }
    }
    func cancel(profile: String, asked: UInt64) {
        cancelled.append(asked)
        held.removeValue(forKey: asked)?.resume(returning: (nil, "cancelled"))
    }
    var slowFor: [String: Double] = [:] // (how long each profile's copy has been slow, as its link says)
    func slow(of profile: String) -> Double? { slowFor[profile] }
}

// An engine that only says which app Margin started (the restored-window sweep's one question).
final class StubLaunchEngine: HostedEngine {
    var safariPid: pid_t?
    func safariRun() -> HostSafariRun? { safariPid.map { HostSafariRun(pid: $0, hosting: true, hosted: false) } }
    // (A wake's evidence, as the engine gives it: the windows each press of Safari's menu opens, and whether Safari runs.)
    var windowsPerPress = 0
    var presses = 0
    var runs: Bool?
    var quitting = false
    var countedQuitting = 0 // (the woken windows counted while Margin quits)
    func hideWoken(bundleId: String) { presses += 1 }
    func wokenWindows(bundleId: String) -> Int {
        if quitting { countedQuitting += 1 }
        return presses * windowsPerPress
    }
    func appRuns(bundleId: String) -> Bool? { runs }
    // (Safari's own full-screen Spaces, and how many more looks one stays listed once it's emptied: macOS taking it down.)
    var fullScreen: Set<UInt64>?
    var listedLooks = 0
    private(set) var listedReads = 0
    var mayCloseRestored: () -> Bool = { true }
    func canCloseRestoredSafari(pid: pid_t) async -> Bool { safariPid == pid && mayCloseRestored() }
    func ownFullScreenSpaces(bundleId: String) -> Set<UInt64>? { fullScreen }
    func fullScreenSpacesListed(_ spaces: Set<UInt64>) -> Set<UInt64>? {
        listedReads += 1
        if listedLooks > 0 { listedLooks -= 1; return spaces }
        return []
    }
    func open(app target: HostTarget, in placement: HostPlacement, marginWindow: Int, marginSpace: UInt64, asksFirst: Bool, takeOutside: Bool, wanted: (@MainActor () -> Bool)?) async -> HostResult { .failed(.margin, "stub") }
    func show(_ id: HostID) async -> HostResult { .failed(.margin, "stub") }
    func close(_ id: HostID) async {}
    func pageRectChanged(_ placement: HostPlacement) async -> Bool { false }
    func parkShown(why: String) async {}
    var shown: HostID? { nil }
    var hasHosts: Bool { false }
    func isHosted(_ id: HostID) -> Bool { false }
    func mode(of id: HostID) -> HostMode? { nil }
    var shownWindow: Int? { nil }
    func activateShown(at point: CGPoint?) async {}
    func hostingSpace(ofWindow number: Int, allowDesktop: Bool) -> UInt64? { nil }
    func target(ofWindow number: Int) -> HostTarget? { nil }
    func launchedPid(bundleId: String) -> pid_t? { bundleId == safariIdentifier ? safariPid : nil }
}

// What Margin's windows draw over `session` (its state's text, the core's: `stateText`), read back as the page would.
func drawnState(_ session: HostedSession) -> JSONObject {
    (try? JSONSerialization.jsonObject(with: Data(session.stateText().utf8))) as? JSONObject ?? [:]
}

func restoredSweepTests(_ library: Library) {
    for reason in ["dialog", "relinked", "new process", "second window"] {
        let stub = StubLaunchEngine()
        stub.safariPid = 4242
        let links = FakeHostedLinks()
        links.profiles = ["s-default"]
        links.restored = ["s-default": [5, 6]]
        links.windowsOf = links.restored
        let session = HostedSession(library: library, engine: stub, links: links)
        session.sleep = { _ in await Task.yield() }
        var checks = 0
        stub.mayCloseRestored = { [weak stub] in
            checks += 1
            switch reason {
            case "relinked": links.epochs["s-default"] = "another"; return true
            case "new process": stub?.safariPid = 4243; return true
            case "second window": return checks == 1
            default: return false
            }
        }
        if reason == "dialog" { session.sweepRestoredSafariWindows() }
        hostRun { _ = await session.safariLinked("s-default") }
        check("restored window cleanup rechecks each request and stops on \(reason)",
              checks > 0 && links.asked.filter { $0.type == "closeWindow" }.count == (reason == "second window" ? 1 : 0))
    }
    let stub = StubLaunchEngine()
    let links = FakeHostedLinks()
    links.profiles = ["s-default", "s-work"]
    links.restored = ["s-default": [5, 6], "s-work": [9]]
    let s = HostedSession(library: library, engine: stub, links: links)
    s.sleep = { _ in await Task.yield() }
    func closes() -> [String] { links.asked.filter { $0.type == "closeWindow" }.map { "\($0.profile):\(int($0.payload["windowId"]) ?? -1)" }.sorted() }
    s.sweepRestoredSafariWindows()
    hostRun { await Task.yield() }
    check("hosted sweep: a Safari the person opened (not started by Margin): none of its windows closed", closes().isEmpty)
    stub.safariPid = 4242
    s.sweepRestoredSafariWindows()
    hostRun { for _ in 0..<5 { await Task.yield() } }
    check("hosted sweep: Safari started by Margin: every restored window of each linked profile closed by its copy", closes() == ["s-default:5", "s-default:6", "s-work:9"], "\(closes())")
    links.asked = []
    s.sweepRestoredSafariWindows()
    hostRun { for _ in 0..<5 { await Task.yield() } }
    check("hosted sweep: once per link (the next poll closes nothing again)", closes().isEmpty, "\(closes())")
    // A later link of the same run of Safari (its copy's background started again, a press, a link from another app
    // opening a window of a profile that had none): what it lists isn't Safari's restored, never swept (2026-12-01
    // 00:12:06.658: the split's main window, Margin's own, closed at the profile's second link).
    links.epochs["s-work"] = "e2"
    links.restored["s-work"] = [11, 300]
    s.sweepRestoredSafariWindows()
    hostRun { for _ in 0..<5 { await Task.yield() } }
    check("hosted sweep: a profile linked again in the same run of Safari: nothing of it closed (none of its windows Safari's restored)", closes().isEmpty, "\(closes())")
    // Safari started again by Margin (a new run): its first link's restored windows swept.
    stub.safariPid = 4343
    links.epochs["s-work"] = "e3"
    links.restored["s-work"] = [12]
    links.restored["s-default"] = []
    s.sweepRestoredSafariWindows()
    hostRun { for _ in 0..<5 { await Task.yield() } }
    check("hosted sweep: Safari started again by Margin: its first link's restored windows swept", closes() == ["s-work:12"], "\(closes())")
    links.asked = []
    s.options.closesRestoredSafariWindows = false
    links.epochs["s-default"] = "e3"
    s.sweepRestoredSafariWindows()
    hostRun { for _ in 0..<5 { await Task.yield() } }
    check("hosted sweep: off: nothing closed", closes().isEmpty)

    // A Safari Margin started with a full-screen Space of its own as a profile links (its windows restored in full screen,
    // left so by a quit with the link down): the profile's restored windows closed, gone from its copy's windows and that
    // Space gone from the window server's list, before it's said linked, so Margin's own window is asked only then. Left to
    // the poll's sweep, Safari opened Margin's window in that Space, still there, and it never got one of its own
    // (2026-11-25 12:50:14-22).
    for late in [false, true] {
        let stub = StubLaunchEngine()
        stub.safariPid = 4242
        stub.fullScreen = late ? [] : [3327]
        let links = FakeHostedLinks()
        links.profiles = ["s-default"]
        links.restored = ["s-default": [96]]
        links.windowsOf = ["s-default": [96]]
        var order: [String] = []
        links.onCloseWindow = { id in
            order.append("close \(id)")
            links.windowsOf["s-default"]?.removeAll { $0 == id }
            stub.fullScreen = late ? [3327] : []
            stub.listedLooks = 3 // (listed a while longer as macOS takes it down)
        }
        let s = HostedSession(library: library, engine: stub, links: links)
        s.sleep = { _ in await Task.yield() }
        let linked = hostRun { await s.safariLinked("s-default") }
        order.append("linked")
        check("hosted restored: a full-screen Space of Safari's appearing late \(late): its restored windows closed and gone, the Space gone, then linked",
              linked == true && order == ["close 96", "linked"] && stub.listedReads >= 4 && stub.listedLooks == 0, "\(order) reads \(stub.listedReads)")
        links.asked = []
        s.sweepRestoredSafariWindows()
        hostRun { for _ in 0..<5 { await Task.yield() } }
        check("hosted restored: the poll's sweep after it closes nothing again (once per link)", !links.asked.contains { $0.type == "closeWindow" })
    }
    do {
        // None such: its restored windows closed and gone all the same before it's said linked (a window Safari was still
        // restoring in full screen, its Space not listed yet at the link, closed by the poll's sweep just after Margin's
        // window was asked, was taken for that window: 2026-12-05 17:17:49, the open failed and Safari was quit).
        let stub = StubLaunchEngine()
        stub.safariPid = 4242
        stub.fullScreen = []
        let links = FakeHostedLinks()
        links.profiles = ["s-default"]
        links.restored = ["s-default": [96]]
        links.windowsOf = ["s-default": [96]]
        var order: [String] = []
        links.onCloseWindow = { id in
            order.append("close \(id)")
            links.windowsOf["s-default"]?.removeAll { $0 == id }
        }
        let s = HostedSession(library: library, engine: stub, links: links)
        s.sleep = { _ in await Task.yield() }
        let linked = hostRun { await s.safariLinked("s-default") }
        order.append("linked")
        check("hosted restored: no full-screen Space of Safari's at the link: its restored windows closed and gone all the same before it's said linked",
              linked == true && order == ["close 96", "linked"] && stub.listedReads == 0, "\(order) \(links.asked.map(\.type))")
        links.asked = []
        s.sweepRestoredSafariWindows()
        hostRun { for _ in 0..<5 { await Task.yield() } }
        check("hosted restored: …the poll's sweep after it closes nothing again (once per run)", !links.asked.contains { $0.type == "closeWindow" })
    }
    do {
        // The poll's sweep closing them already as the profile links (it came first): waited for, gone from its copy's
        // windows, before it's said linked; never closed twice.
        let stub = StubLaunchEngine()
        stub.safariPid = 4242
        stub.fullScreen = []
        let links = FakeHostedLinks()
        links.profiles = ["s-default"]
        links.restored = ["s-default": [96, 97]]
        links.windowsOf = ["s-default": [96, 97]]
        var order: [String] = []
        let s = HostedSession(library: library, engine: stub, links: links)
        var looks = 0
        s.sleep = { _ in
            looks += 1
            // (Safari takes the sweep's windows down a few looks later.)
            if looks == 3 { links.windowsOf["s-default"] = []; order.append("gone") }
            await Task.yield()
        }
        links.onCloseWindow = { id in order.append("close \(id)") }
        s.sweepRestoredSafariWindows()
        let linked = hostRun { await s.safariLinked("s-default") }
        order.append("linked")
        let closes = links.asked.filter { $0.type == "closeWindow" }.count
        check("hosted restored: the sweep's closes under way at the link: waited for, gone from its copy's windows, before it's said linked (each closed once)",
              linked == true && order.last == "linked" && order.dropLast().contains("gone") && closes == 2, "\(order) closes \(closes)")
    }
}

// The default browser made ready out of sight at Margin's launch (HostedSession.prepareBrowser, Tirth 2026-11-16): the
// real engine on the stand-in window manager playing the real Mac's full-screen pacing (`staged`).
func preparedBrowserTests(_ library: Library) {
    struct Rig { let w: FakeHostWorld; let engine: HostEngine; let links: FakeHostedLinks; let session: HostedSession; let window: FakeHostedWindow; let copy: () -> [Int: Int] }
    func rig() -> Rig {
        let w = FakeHostWorld()
        w.staged = true
        let engine = HostEngine(system: w, marker: nil, pid: 1)
        engine.options.privateRetire = 0
        let links = FakeHostedLinks()
        let session = HostedSession(library: library, engine: engine, links: links)
        session.sleep = { _ in await Task.yield() }
        let window = FakeHostedWindow(id: 1, number: FakeHostWorld.marginWindow)
        session.window = { id in id == nil || id == 1 ? window : nil }
        engine.requestSafariWindow = { await session.requestSafariWindow($0) }
        engine.closeSafariWindow = { await session.closeSafariWindow($0, $1) }
        engine.safariFullScreen = { await session.safariFullScreen($0, $1, $2) }
        engine.safariLinked = { await session.safariLinked($0) }
        engine.onEvent = { session.hostEvent($0) }
        engine.loading = { session.loading($0) }
        engine.hostedWindow = { session.hosted($0) }
        engine.cover = { session.cover($0) }
        final class Box { var windows: [Int: Int] = [:] }
        let box = Box()
        // As the real Mac (2026-11-16): a Safari started with no Dock icon is started hidden; asked for an unfocused
        // window while hidden it answers the window's id but orders nothing in (no window-server window until it's
        // unhidden). Asked focused, it comes to the front (unhidden) and macOS switches to the Space its new window
        // opens in, the Desktop.
        w.launchesHidden = ["com.apple.Safari"]
        links.onNewWindow = { id, payload in
            guard let pid = w.running(bundleId: "com.apple.Safari").first?.pid else { return }
            let n = w.nextWindow
            w.nextWindow += 1
            w.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop])
            w.apps[pid]?.windows.append(n)
            box.windows[id] = n
            w.serverFrom[n] = w.clock + 0.25 // (made in ~250 ms, as the real Mac's log shows for a focused one)
            let focused = payload["background"] as? Bool != true && payload["focused"] as? Bool != false
            if focused {
                if w.hidden.remove(pid) != nil { w.unhiddenAt[pid] = w.clock }
                w.current = FakeHostWorld.desktop
                w.currentSince = w.clock
            } else if w.hidden.contains(pid) {
                w.madeOnUnhide.insert(n)
            }
        }
        links.onSetWindowState = { id, on in
            guard let n = box.windows[id], let pid = w.wins[n]?.pid else { return }
            w.applyFullScreen(pid: pid, window: n, on)
        }
        links.onCloseWindow = { id in if let n = box.windows.removeValue(forKey: id) { w.closeWindow(n) } }
        links.profiles = ["s-default"] // (its copy links as Safari starts)
        return Rig(w: w, engine: engine, links: links, session: session, window: window, copy: { box.windows })
    }
    let safari = HostTarget.safariWindow("s-default").id
    do {
        let r = rig()
        r.engine.options.processPlacement = true
        if library.space(ofWindow: 1) == nil { _ = library.perform("createSpace", ["windowId": 1, "name": "Prepared", "emoji": "⚡"]) }
        r.session.takeLibraryRequests()
        let make = r.links.onNewWindow
        r.links.onNewWindow = { id, payload in
            make?(id, payload)
            if let app = r.w.running(bundleId: safariIdentifier).first { r.w.appModal[app.pid] = 817 }
        }
        hostRun {
            _ = library.perform("newTab", ["windowId": 1, "url": "https://prompt.example/"])
            await r.session.idle()
        }
        check("a new window with a pending Safari question stays open outside the session, with a hint in the requesting window",
              r.copy().count == 1 && r.session.safariWindows.isEmpty && r.engine.launched.isEmpty &&
              r.window.pushed.contains { $0.contains("Safari needs an answer") } &&
              !r.links.types().contains("hostShow") && !r.links.types().contains("closeWindow"),
              "\(r.links.types()) \(r.session.safariWindows) \(r.session.done.suffix(4))")
        hostRun { await r.engine.quitAll() }
        check("the unclaimed Safari window survives quit", r.copy().count == 1 &&
              r.w.running(bundleId: safariIdentifier).first.map { r.w.appModal[$0.pid] == 817 } == true &&
              !r.links.types().contains("closeWindow"))
        for item in library.items().map(\.id) { _ = library.perform("closeTab", ["windowId": 1, "tabId": item]) }
    }
    func prepare(_ r: Rig, _ setting: String? = nil) -> [String] {
        var lines: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { lines.append($0) }
        hostRun { await r.session.prepareBrowser(setting: setting); await r.session.idle() }
        Diagnostics.echo = echo
        return lines
    }
    do {
        let r = rig()
        let lines = prepare(r)
        let n = r.copy()[90] ?? 0
        let host = r.engine.hosts[safari]
        check("prepared: Safari started with no Dock icon at launch, counted as Margin's (its restored windows swept, quit at quit)",
              r.w.calls.contains("launch com.apple.Safari") && r.engine.launchedPid(bundleId: safariIdentifier) != nil, "\(r.w.calls)")
        check("prepared: its window asked of the copy as a blank page, focused (a hidden Safari orders no unfocused window in)",
              r.links.asked.first { $0.type == "newWindow" }.map { $0.payload["url"] as? String == "about:blank" && $0.payload["background"] == nil && $0.payload["focused"] == nil } == true,
              "\(r.links.asked.first { $0.type == "newWindow" }?.payload ?? [:])")
        let unhide = r.w.calls.firstIndex { $0.hasPrefix("unhide") } ?? -1, ask = r.w.calls.firstIndex { $0.hasPrefix("copy") || $0.hasPrefix("reserve") } ?? -1
        check("prepared: the hidden Safari unhidden (never activated) before its window was asked, and the window found",
              unhide >= 0 && (ask < 0 || unhide < ask) && r.w.hidden.isEmpty && n != 0 && r.engine.hosts[safari]?.window == n, "\(r.w.calls)")
        check("prepared: macOS's switch to the Desktop as Safari came to the front undone at once", r.w.current == FakeHostWorld.marginSpace && r.w.offMargin == 0
              && r.w.calls.contains("current \(FakeHostWorld.marginSpace)") && r.w.dropped == 0, "\(r.w.calls)")
        check("prepared: full screen at the page area by the early path, then parked out of sight (a private Space), nothing shown",
              host?.phase == .parked && host?.member == true && r.w.wins[n]?.fullScreen == true && r.w.wins[n]?.priv != nil && r.engine.shown == nil
              && r.w.bounds(window: n) == CGRect(x: 260, y: 41, width: 1244, height: 933), "\(String(describing: host?.phase)) \(String(describing: r.w.wins[n]))")
        check("prepared: never seen: under one freeze (macOS's switch to its new Space undone within one read), Mission Control Margin's only, Margin's window above it while it was in its Space",
              r.w.freezes == 1 && r.w.reveals == 1 && r.w.offMargin <= 0.0051 && r.w.listsMarginOnly && r.w.movedBeforeDelivery == 0 && r.w.lateDrops == 0 && r.window.covers == [n, nil] && r.window.hostings.isEmpty,
              "\(r.window.covers) \(r.w.freezes) \(r.w.offMargin)")
        check("prepared: its app never activated, no loading bar", !r.w.calls.contains { $0.hasPrefix("activate") } && r.window.loadings.isEmpty && r.window.loadingTabsSaid.isEmpty)
        check("prepared: said with its time", lines.contains { $0.contains("browser prepared in") && $0.contains("parked out of sight") }, "\(lines.filter { $0.contains("prepared") })")

        // ---- the first web item: a switch-in, then its tab ----
        let mark = r.links.asked.count, freezes = r.w.freezes
        if library.space(ofWindow: 1) == nil { _ = library.perform("createSpace", ["windowId": 1, "name": "Prepared", "emoji": "⚡"]) }
        r.session.takeLibraryRequests()
        let t0 = r.w.clock
        hostRun { _ = library.perform("newTab", ["windowId": 1, "url": "https://first.example/"]); await r.session.idle() }
        check("prepared: the first web item a switch-in (no new window, no full screen), then its tab",
              r.engine.shown == safari && r.links.types(since: mark) == ["hostShow"] && r.w.inMargin == [n] && r.w.freezes == freezes && r.w.clock - t0 < 0.1,
              "\(r.links.types(since: mark)) \(r.w.clock - t0) \(r.w.inMargin)")

        // ---- quit: the prepared window closed by its copy, the Safari Margin started quit ----
        hostRun { await r.engine.quitAll() }
        check("prepared: quit: its window closed by its copy, Safari (Margin's) quit, nothing left", r.links.types().contains("closeWindow") && r.w.running(bundleId: "com.apple.Safari").isEmpty
              && r.w.listsMarginOnly && r.w.privates.isEmpty, "\(r.links.types()) \(r.w.apps.keys)")
        for item in library.items().map(\.id) { _ = library.perform("closeTab", ["windowId": 1, "tabId": item]) }
    }
    do {
        // The list the new window is told apart from read after Safari's unhide settled: its restored window, ordered in
        // only as it's unhidden, is in it and never taken for the new one. Read at once after the unhide, the restored one
        // looks new (and comes first).
        for settle in [true, false] {
            let r = rig()
            r.w.restoredOnUnhide = ["com.apple.Safari"]
            r.w.axCurrentOnly = true // (Accessibility lists only the current Space's windows: not Safari's on the Desktop)
            if !settle { r.engine.options.unhideSettle = 0; r.engine.options.windowWait = 1 }
            let lines = prepare(r)
            let n = r.copy()[90] ?? 0
            if settle {
                check("prepared: Safari's restored window ordered in as it's unhidden is read before the ask: the new window found, prepared",
                      r.engine.hosts[safari]?.phase == .parked && r.engine.hosts[safari]?.window == n && lines.contains { $0.contains("browser prepared in") }, "\(lines.filter { $0.contains("prepared") || $0.contains("Safari") })")
            } else {
                check("prepared: (the list read at once after the unhide: its restored window, ordered in first, taken for the new one)",
                      r.engine.hosts[safari].map { $0.window != n } ?? true, "\(String(describing: r.engine.hosts[safari]?.window)) \(n) \(lines.filter { $0.contains("prepared") })")
            }
            hostRun { await r.engine.quitAll() }
        }
    }
    do {
        // The prepared window quit unused: closed by its copy too.
        let r = rig()
        _ = prepare(r)
        hostRun { await r.engine.quitAll() }
        check("prepared: quit before it's used: its window closed by its copy, Safari quit", r.links.types().contains("closeWindow") && r.w.running(bundleId: "com.apple.Safari").isEmpty && r.w.listsMarginOnly)
    }
    do {
        // The person's own Safari, running with their windows (margin-core session/restart.rs, 2026-11-26): nothing made
        // ready in it, which would host it as it is before they're asked whether Margin restarts it (asked at the first
        // show they want); never restarted or quit by the launch, its windows untouched.
        let r = rig()
        let pid = r.w.start("com.apple.Safari", policy: .regular, windows: 2)
        let theirs = r.w.apps[pid]?.windows ?? []
        let lines = prepare(r)
        check("prepared: the person's Safari not made ready (asked about at its first show): never launched or quit, nothing hosted, its windows untouched",
              !r.w.calls.contains { $0.hasPrefix("launch") || $0.hasPrefix("terminate") } && r.engine.hosts[safari] == nil
              && theirs.allSatisfy { r.w.wins[$0]?.fullScreen == false && r.w.spaces(window: $0) == [FakeHostWorld.desktop] }
              && lines.contains { $0.contains("browser not prepared: Safari was opened outside Margin (asked about at its first show)") },
              "\(r.w.calls) \(lines.filter { $0.contains("browser") })")
        hostRun { await r.engine.quitAll() }
        check("prepared: quit: the person's Safari left running", r.w.apps[pid] != nil && theirs.allSatisfy { r.w.wins[$0] != nil })
    }
    do {
        // A Safari started with Margin's hosting arguments (by a Margin before this one): read from its process, never
        // asked about, shown at once.
        let r = rig()
        let pid = r.w.start("com.apple.Safari", policy: .accessory, windows: 2)
        r.w.argumentsOf[pid] = r.engine.options.safariArguments
        if library.space(ofWindow: 1) == nil { _ = library.perform("createSpace", ["windowId": 1, "name": "Restart", "emoji": "⚡"]) }
        r.session.takeLibraryRequests()
        let pushes = r.window.pushed.count
        hostRun { _ = library.perform("newTab", ["windowId": 1, "url": "https://asked.example/"]); await r.session.idle() }
        check("restart: a Safari with Margin's hosting arguments: never asked, shown at once, never quit or started again",
              !r.window.pushed.dropFirst(pushes).contains { $0.contains("safari-restart") } && r.engine.shown == safari && r.engine.hosts[safari]?.pid == pid
              && !r.w.calls.contains { $0.hasPrefix("terminate") || $0.hasPrefix("launch") }, "\(r.links.types()) \(r.w.calls)")
        hostRun { await r.engine.quitAll() }
        for item in library.items().map(\.id) { _ = library.perform("closeTab", ["windowId": 1, "tabId": item]) }
    }
    for answer in ["restart", "later"] {
        // Its first show (margin-core session/restart.rs): asked in Margin's window, the show waiting meanwhile. Restart
        // Safari: theirs quit, Margin's started with no Dock icon and the hosting arguments, its copy linked again, then
        // the item shown in it. Not now: shown in theirs, as it is.
        let r = rig()
        let pid = r.w.start("com.apple.Safari", policy: .regular, windows: 2)
        if library.space(ofWindow: 1) == nil { _ = library.perform("createSpace", ["windowId": 1, "name": "Restart", "emoji": "⚡"]) }
        r.session.takeLibraryRequests()
        let pushes = r.window.pushed.count
        hostRun { _ = library.perform("newTab", ["windowId": 1, "url": "https://asked.example/"]); await r.session.idle() }
        let asked = r.window.pushed.dropFirst(pushes).filter { $0.contains("safari-restart") }
        check("restart (\(answer)): a web item's first show in the person's Safari: asked in Margin's window, nothing hosted or asked of its copy meanwhile",
              asked == [#"{"type":"hostNote","kind":"safari-restart"}"#] && r.engine.hosts[safari] == nil && !r.links.types().contains("newWindow") && r.w.apps[pid] != nil,
              "\(asked) \(r.links.types())")
        // (The answer wakes the waiting show, which takes the session's turn back at the core's next run: waited for, then
        // its open, before looking.)
        hostRun {
            _ = r.session.uiRequest("safariRestart", ["action": answer])
            var turns = 0
            repeat { await Task.yield(); await r.session.idle(); turns += 1 } while r.engine.shown == nil && turns < 200
        }
        let now = r.w.running(bundleId: "com.apple.Safari").first?.pid ?? 0
        if answer == "restart" {
            check("restart: Restart Safari: the person's quit, Margin's started with no Dock icon and the hosting arguments, then the item shown in it",
                  r.w.apps[pid] == nil && now != 0 && now != pid && r.w.apps[now]?.policy == .accessory && r.w.lastArguments == r.engine.options.safariArguments
                  && r.engine.shown == safari && r.engine.hosts[safari]?.pid == now && r.engine.launchedPid(bundleId: safariIdentifier) == now && r.links.types().contains("hostShow"),
                  "\(r.w.calls) \(r.links.types())")
        } else {
            check("restart: Not now: shown in the person's Safari as it is, never quit or started again",
                  now == pid && r.engine.shown == safari && r.engine.hosts[safari]?.pid == pid && !r.w.calls.contains { $0.hasPrefix("terminate") || $0.hasPrefix("launch") }
                  && r.links.types().contains("hostShow"), "\(r.w.calls) \(r.links.types())")
        }
        hostRun { await r.engine.quitAll() }
        for item in library.items().map(\.id) { _ = library.perform("closeTab", ["windowId": 1, "tabId": item]) }
    }
    do {
        // An unsupported setting: Safari, said.
        let r = rig()
        let lines = prepare(r, "chrome")
        check("prepared: an unsupported default browser (chrome): Safari prepared, said once", r.engine.hosts[safari]?.phase == .parked
              && lines.filter { $0.contains("isn't supported yet: Safari") }.count == 1, "\(lines.filter { $0.contains("browser") })")
        check("prepared: the setting's table: safari only, by its bundle", DefaultBrowser.resolve(nil) == ("safari", safariIdentifier) && DefaultBrowser.resolve("Safari").bundleId == safariIdentifier)
        hostRun { await r.engine.quitAll() }
    }
    do {
        // No early full screen: not prepared (it couldn't be out of sight), nothing started.
        let r = rig()
        r.engine.options.earlyFullScreen = false
        let lines = prepare(r)
        check("prepared: no early full screen: not prepared, nothing started, said", r.w.calls.isEmpty && r.engine.hosts.isEmpty
              && lines.contains { $0.contains("browser not prepared") && $0.contains("out of sight") }, "\(r.w.calls) \(lines.filter { $0.contains("prepared") })")
    }
    do {
        // Something shown already (the person picked an app first): not prepared, the app left as it is.
        let r = rig()
        r.engine.options.earlyFullScreen = true
        hostRun { _ = await r.engine.open(app: .app("com.apple.TextEdit"), in: r.window.idlePlacement!, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
        let lines = prepare(r)
        // (docs/LINK-RESILIENCE.md §2: its window kept for when nothing is shown, never dropped; nothing parked for it.)
        check("prepared: something shown in Margin's window: its window not made now, kept for later; it stays shown", r.engine.shown == HostTarget.app("com.apple.TextEdit").id && r.engine.hosts[safari] == nil
              && lines.contains { $0.contains("its window made ready once nothing is") } && !lines.contains { $0.contains("browser not prepared") }, "\(lines.filter { $0.contains("prepared") || $0.contains("made ready") })")
        hostRun { await r.engine.quitAll() }
    }
    // ---- the start (since 2026-12-10, no start screen): the extension never links: the item shown last left to its own show ----
    do {
        let r = rig()
        r.links.profiles = []
        r.links.notInMenu = ["s-default"] // (its copy never links: nothing Safari's menu opens links it)
        r.session.options.firstCopiesPace = 0
        r.session.options.startupWait = 600 // (the stand-in's preparation is many waits' turns long: never "taking longer" here)
        r.window.isFullScreen = true
        // (A web item shown last: the start waits for its profile, docs/LINK-RESILIENCE.md §2; gone again after.)
        if library.space(ofWindow: 1) == nil { _ = library.perform("createSpace", ["windowId": 1, "name": "Prepared", "emoji": "⚡"]) }
        let waits: JSONObject = ["spaceId": library.space(ofWindow: 1) ?? "", "selected": true, "lastUsed": 9e12, "title": "Waits", "url": "https://waits.example/",
                                 "target": ItemTarget.web(browser: "safari", profile: nil).json]
        library.store([["collection": "tabs", "id": "t-waits", "value": waits]], at: 9e12)
        defer { library.store([["collection": "tabs", "id": "t-waits", "deleted": true]], at: 9e12 + 1) }
        r.session.resumeLast(r.window)
        let screen = r.session.startupShown, first = r.window.slowShowings
        _ = prepare(r)
        func spin(_ done: () -> Bool) -> Bool {
            let until = Date().addingTimeInterval(5)
            while !done(), Date() < until { hostRun { await r.session.idle() }; RunLoop.main.run(until: Date().addingTimeInterval(0.02)) }
            return done()
        }
        let over = spin { r.session.done.contains { $0.contains("browser not prepared") } && r.session.resuming == nil }
        check("start: the browser's extension never links: no start screen (its item's own loader from the first frame), the preparation given up, said; its item left to its own show",
              !screen && first == ["Waits"] && over && r.window.stuck == nil && r.window.stucks.isEmpty && !r.session.startupShown,
              "\(first) \(r.window.stucks) \(r.session.done.suffix(4))")
        hostRun { await r.engine.quitAll() }
    }
    // ---- a profile with no window, woken through Safari's menu for the preparation (2026-11-17 14:05) ----
    func wakeRig() -> (Rig, () -> Int?) {
        let r = rig()
        r.links.profiles = [] // (its copy isn't running: the profile has no window)
        r.links.wakes = ["s-default"]
        r.session.options.firstCopiesPace = 0 // (no copy of Safari's own to wait for here)
        final class Woken { var n: Int? }
        let woken = Woken()
        // (The window the menu opens: in the current Space, Margin's, at the normal level, as an accessory Safari's do.)
        r.links.onMenuOpen = { _ in
            guard let pid = r.w.running(bundleId: "com.apple.Safari").first?.pid else { return }
            let n = r.w.nextWindow
            r.w.nextWindow += 1
            r.w.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [r.w.current])
            r.w.apps[pid]?.windows.append(n)
            woken.n = n
        }
        let closes = r.links.onCloseWindow
        r.links.onCloseWindow = { id in if id == 77, let n = woken.n { r.w.closeWindow(n) } else { closes?(id) } }
        return (r, { woken.n })
    }
    do {
        // Something shown before the wake: the profile isn't woken at all (nothing opened for a preparation that won't be).
        let (r, _) = wakeRig()
        hostRun { _ = await r.engine.open(app: .app("com.apple.calculator"), in: r.window.idlePlacement!, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
        let lines = prepare(r)
        check("wake: something shown before a profile with no window would be woken: never woken through Safari's menu, nothing opened, not prepared, said",
              r.links.menuOpens.isEmpty && r.engine.hosts[safari] == nil && lines.contains { $0.contains("browser not prepared") && $0.contains("not woken") },
              "\(r.links.menuOpens) \(lines.filter { $0.contains("prepared") || $0.contains("woken") })")
        hostRun { await r.engine.quitAll() }
    }
    do {
        // Woken with nothing shown, then an app shown before the preparation's turn (its preparation given up): the window
        // the menu opened parked out of sight as it came, and closed by its copy.
        let (r, wokenWindow) = wakeRig()
        let calc = HostTarget.app("com.apple.calculator")
        let place = r.window.idlePlacement!
        let pick = r.links.onMenuOpen
        r.links.onMenuOpen = { p in
            pick?(p)
            Task { _ = await r.engine.open(app: calc, in: place, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
        }
        let lines = prepare(r)
        hostRun { for _ in 0..<20 { await Task.yield() } }
        let n = wokenWindow() ?? -1
        check("wake: the profile woken (nothing shown then), an app shown before the preparation's turn: not prepared, the woken window closed by its copy",
              r.links.menuOpens == ["s-default"] && r.engine.shown == calc.id && r.engine.hosts[safari] == nil
              && r.links.asked.contains { $0.type == "closeWindow" && int($0.payload["windowId"]) == 77 } && r.w.wins[n] == nil
              && lines.contains { $0.contains("the window opened to wake the profile closed (its preparation given up): ok") },
              "\(r.links.asked.map(\.type)) \(String(describing: r.w.wins[n])) \(lines.filter { $0.contains("wake") || $0.contains("prepared") })")
        check("wake: the woken window parked out of sight as it came (it opened in Margin's Space, over what's shown), said once",
              lines.filter { $0.contains("it opened only to wake a profile parked out of sight") }.count == 1, "\(lines.filter { $0.contains("wake") })")
        hostRun { await r.engine.quitAll() }
        check("wake: quit: nothing of it left", r.w.privates.isEmpty && r.w.listsMarginOnly, "\(r.w.privates)")
    }
    do {
        // (2026-12-10, the real screen: Safari active, one of its windows shown in full screen: the window its menu opened
        // came in full screen in a Space of its own, macOS slid to it, the display left black once it was destroyed.)
        // Safari active before the press: Margin made the active app first, then the menu pressed; not active: as before.
        let (r, _) = wakeRig()
        var order: [String] = []
        var active = true
        r.session.safariActive = { active }
        r.session.activateMargin = { order.append("activate"); active = false }
        let opened = r.links.onMenuOpen
        r.links.onMenuOpen = { p in order.append("press"); opened?(p) }
        let lines = prepare(r)
        check("wake: Safari active before Safari's menu is pressed: Margin made the active app first, said; then pressed once",
              order == ["activate", "press"] && lines.contains { $0.contains("Margin made the active app before Safari's menu is pressed") && !$0.contains("still active") },
              "\(order) \(lines.filter { $0.contains("active") })")
        hostRun { await r.engine.quitAll() }
        let (k, _) = wakeRig()
        var calls: [String] = []
        k.session.safariActive = { false }
        k.session.activateMargin = { calls.append("activate") }
        let pressed = k.links.onMenuOpen
        k.links.onMenuOpen = { p in calls.append("press"); pressed?(p) }
        _ = prepare(k)
        check("wake: Safari not active: its menu pressed as before, Margin's activation not touched", calls == ["press"], "\(calls)")
        hostRun { await k.engine.quitAll() }
    }
    do {
        // Woken, and Margin's own window made for it: the woken window closed as before; never parked once Margin asked
        // for its own window (that one is Margin's, prepared as before).
        let (r, wokenWindow) = wakeRig()
        let lines = prepare(r)
        let n = wokenWindow() ?? -1, mine = r.copy()[90] ?? 0
        check("wake: woken and prepared: the woken window closed by its copy, Margin's own window prepared (never taken for a woken one)",
              r.engine.hosts[safari]?.phase == .parked && r.engine.hosts[safari]?.window == mine && r.w.wins[n] == nil
              && lines.contains { $0.contains("the window opened to wake the profile closed: ok") } && lines.contains { $0.contains("browser prepared in") },
              "\(String(describing: r.engine.hosts[safari]?.window)) \(mine) \(lines.filter { $0.contains("wake") || $0.contains("prepared") })")
        hostRun { await r.engine.quitAll() }
    }
    do {
        // (2026-11-20 11:17:35, the real Mac: the copy linked through a window Safari restored (96) before the press's
        // window was reported; only 96 was known at the link, so only 96 was closed (already gone: swept as restored),
        // the press's window was left open, its private Space released, and it fell into Margin's Space over Maps.)
        let (r, wokenWindow) = wakeRig()
        r.links.wakes = []
        let opened = r.links.onMenuOpen
        r.links.onMenuOpen = { p in
            opened?(p)
            r.links.profiles.append(p) // (linked at once, through the restored window)
            r.links.windowsOf[p] = [96]
            r.links.restored[p] = [96]
        }
        // (The press's window, the copy's 77, reported after the link, before Margin's own window is made.)
        let made = r.links.onNewWindow
        r.links.onNewWindow = { id, payload in
            if r.links.windowsOf["s-default"]?.contains(77) == false { r.links.windowsOf["s-default", default: []].append(77) }
            made?(id, payload)
        }
        let lines = prepare(r)
        let n = wokenWindow() ?? -1
        check("wake: the copy linked through a restored window before the press's was reported: the press's window, come since, closed with it (never left open)",
              r.links.asked.contains { $0.type == "closeWindow" && int($0.payload["windowId"]) == 77 } && r.w.wins[n] == nil && r.engine.hosts[safari]?.phase == .parked
              && lines.contains { $0.contains("1 more that came after its copy linked") },
              "\(r.links.asked.filter { $0.type == "closeWindow" }.map(\.payload)) \(String(describing: r.w.wins[n])) \(lines.filter { $0.contains("wake") })")
        hostRun { await r.engine.quitAll() }
    }
    do {
        // A woken window its copy didn't close: its private Space kept (never let into Margin's Space), released once it's gone.
        let (r, wokenWindow) = wakeRig()
        let closes = r.links.onCloseWindow
        r.links.onCloseWindow = { _ in } // (its copy answers, the window stays: an id that wasn't the press's window's)
        let lines = prepare(r)
        let n = wokenWindow() ?? -1
        let spaces = r.w.spaces(window: n) ?? []
        check("wake: a woken window not closed: kept in its private Space, out of sight (never in Margin's Space), said",
              r.w.wins[n] != nil && !spaces.contains(FakeHostWorld.marginSpace) && r.w.wins[n]?.priv.map { r.w.privates.contains($0) } == true && r.engine.wokenParked(bundleId: "com.apple.Safari") == [n]
              && lines.contains { $0.contains("private Space of the windows opened to wake a profile kept: 1 of them still open") },
              "\(spaces) parked \(r.engine.wokenParked(bundleId: "com.apple.Safari")) n \(n) \(lines.filter { $0.contains("wake") })")
        r.links.onCloseWindow = closes
        r.w.closeWindow(n)
        r.session.sweepRestoredSafariWindows()
        check("wake: once it's gone: the private Space released (the poll's look)", r.engine.wokenParked(bundleId: "com.apple.Safari").isEmpty && r.engine.wokenWindows(bundleId: "com.apple.Safari") == 0,
              "\(r.engine.wokenWindows(bundleId: "com.apple.Safari"))")
        hostRun { await r.engine.quitAll() }
    }
}

// ---- a profile's copy waited for, waking it through Safari's menu: evidence decides, time only paces (2026-11-17 20:44:
// Safari's first open took 36 s and failed: a press, a fixed 10 s, a second press, 20 s more, given up) ----
func safariWakeTests(_ library: Library) {
    // A session on a clock of its own: each look advances it by `every`; `at` runs things at a time.
    func rig(linked: [String] = ["s-default"], windowsPerPress: Int = 1, runs: Bool? = true) -> (HostedSession, FakeHostedLinks, StubLaunchEngine, () -> Double, (Double, @escaping () -> Void) -> Void) {
        let stub = StubLaunchEngine()
        stub.windowsPerPress = windowsPerPress
        stub.runs = runs
        let links = FakeHostedLinks()
        links.profiles = linked
        let s = HostedSession(library: library, engine: stub, links: links)
        final class Clock { var t = 100.0; var due: [(Double, () -> Void)] = [] }
        let clock = Clock()
        s.now = { clock.t }
        s.sleep = { d in
            clock.t += d
            for (i, job) in clock.due.enumerated().reversed() where job.0 <= clock.t { clock.due.remove(at: i); job.1() }
            await Task.yield()
        }
        return (s, links, stub, { clock.t - 100 }, { t, f in clock.due.append((100 + t, f)) })
    }
    do {
        let (s, links, stub, elapsed, _) = rig(linked: [], windowsPerPress: 0)
        stub.safariPid = 101
        var invitations = 0
        s.inviteSafari = { invitations += 1; links.profiles = ["s-default"] }
        let ok = hostRun { await s.safariLinked("s-default", wakeIf: { elapsed() < 4 }) }
        check("wake: a cold start with no extension is invited before any menu press",
              ok == true && invitations == 1 && links.menuOpens.isEmpty && elapsed() >= 2 && elapsed() < 2.5)
        links.profiles = []
        _ = hostRun { await s.safariLinked("s-default", wakeIf: { elapsed() < 5 }) }
        check("wake: one invitation per cold run", invitations == 1)
    }
    for scenario in ["outside", "replaced", "another copy", "cancelled"] {
        let (s, links, stub, elapsed, at) = rig(linked: [], windowsPerPress: 0)
        if scenario != "outside" { stub.safariPid = 101 }
        if scenario == "replaced" { at(1) { stub.safariPid = 202 } }
        if scenario == "another copy" { at(1) { links.profiles = ["s-work"] } }
        var invitations = 0
        s.inviteSafari = { invitations += 1 }
        _ = hostRun { await s.safariLinked("s-default", wakeIf: { elapsed() < (scenario == "cancelled" ? 1 : 3) }) }
        check("wake: no startup invitation for \(scenario)", invitations == 0 && (scenario == "another copy" || links.menuOpens.isEmpty))
    }
    do {
        // Its window opened at the press; its copy links 35 s later (Safari refusing its native messages while another
        // build's handler is in use): waited for, never pressed again, taken the moment it links.
        let (s, links, _, elapsed, at) = rig()
        at(35) { links.profiles.append("s-p") }
        var ok = false
        hostRun { ok = await s.safariLinked("s-p") }
        check("wake: a press that opened a window: never pressed again; its copy's link waited for (35 s) and taken as it came",
              ok && links.menuOpens == ["s-p"] && s.done.contains { $0.contains("linked in 35.0 s") }, "\(ok) \(links.menuOpens) \(elapsed()) \(s.done.suffix(2))")
        check("wake: the wait said while it lasts", s.done.filter { $0.contains("not linked yet after") }.count >= 6, "\(s.done.suffix(4))")
    }
    do {
        // No window comes of a press (a Safari still starting does nothing at one): pressed again, paced, at most
        // `wakePresses` times, then given up, said why.
        let (s, links, _, elapsed, _) = rig(windowsPerPress: 0)
        var ok = true
        hostRun { ok = await s.safariLinked("s-gone") }
        check("wake: presses that open nothing: pressed again, paced, \(s.options.wakePresses) times, then given up on that evidence",
              !ok && links.menuOpens.count == s.options.wakePresses && links.asked.isEmpty && s.done.contains { $0.contains("opened no window") }, "\(links.menuOpens) \(elapsed()) \(s.done.suffix(2))")
        // ...and a window that comes of the second press: no third.
        let (s2, links2, stub2, _, at2) = rig(windowsPerPress: 0)
        at2(2.5) { stub2.windowsPerPress = 1 }
        at2(12) { links2.profiles.append("s-late") }
        var ok2 = false
        hostRun { ok2 = await s2.safariLinked("s-late") }
        check("wake: a window from the second press: no third, linked", ok2 && links2.menuOpens.count == 2, "\(links2.menuOpens)")
    }
    do {
        // Margin quits while a profile's copy is waited for (2026-11-24 09:15:42: the quit chosen, Safari's menu pressed
        // again 0.07 s later, the quit having let go of the press's window): no press once it quits, the wait given up.
        let (s, links, stub, _, at) = rig()
        at(3) { stub.quitting = true; stub.windowsPerPress = 0 } // (the quit gives back every woken window)
        var ok = true
        hostRun { ok = await s.safariLinked("s-q") }
        check("wake: Margin quits while a copy is waited for: never pressed again, the wait given up and said",
              !ok && links.menuOpens == ["s-q"] && s.done.contains { $0.contains("Margin quits") }, "\(ok) \(links.menuOpens) \(s.done.suffix(2))")
        // ...and a wake asked while it quits: not pressed at all.
        var again = true
        hostRun { again = await s.safariLinked("s-q2") }
        check("wake: asked while Margin quits: not pressed", !again && links.menuOpens == ["s-q"], "\(links.menuOpens)")
    }
    do {
        // The quit begun between two looks (docs/LINK-RESILIENCE.md §3): the waker stops before it counts the windows its
        // presses opened (the quit gives them back: a count then reads as a press that opened nothing, and presses again).
        let (s, links, stub, _, at) = rig()
        at(3) { stub.quitting = true; stub.windowsPerPress = 0 }
        var ok = true
        hostRun { ok = await s.safariLinked("s-q") }
        check("wake: a quit between two looks stops the waker before it counts windows: none counted once it quits, no second press",
              !ok && stub.countedQuitting == 0 && links.menuOpens == ["s-q"], "\(ok) \(stub.countedQuitting) \(links.menuOpens)")
    }
    do {
        // Safari's menu has no item by the name Margin has for the profile (its own names unreadable, 2026-11-18 23:02: four
        // presses and 15 s for nothing): said at once after the one press, never pressed again, not linked.
        let (s, links, _, elapsed, _) = rig(windowsPerPress: 0)
        links.notInMenu = ["s-nameless"]
        var ok = true
        hostRun { ok = await s.safariLinked("s-nameless") }
        check("wake: a profile Safari's menu has no item for: one press, given up at once (not four presses and 15 s), kept as one it can't open",
              !ok && links.menuOpens == ["s-nameless"] && elapsed() < 1 && s.unopenable.contains("s-nameless") && s.done.contains { $0.contains("has no item by the name") },
              "\(ok) \(links.menuOpens) \(elapsed()) \(s.done.suffix(2))")
        var again = true
        hostRun { again = await s.safariLinked("s-nameless") }
        check("wake: … asked again: not pressed again", !again && links.menuOpens == ["s-nameless"])
        s.profileNamesChanged()
        check("wake: … Safari's names read (the folder allowed): it may be opened again", !s.unopenable.contains("s-nameless"))
    }
    do {
        let (s, links, stub, elapsed, at) = rig(linked: [], windowsPerPress: 0)
        stub.safariPid = 101
        links.notInMenu = ["s-default"]
        at(14.8) { links.profiles = ["s-default"] }
        let ok = hostRun { await s.safariLinked("s-default", wakeIf: { elapsed() < 16 }) }
        check("wake: the default copy links late despite a missing menu item, with just one press",
              ok == true && links.menuOpens == ["s-default"] && elapsed() >= 14.8 && elapsed() < 15.3 && s.unopenable.isEmpty)
        links.profiles = []
        check("wake: a successful link invalidated the missing item", s.unopenable.isEmpty)
    }
    do {
        let (s, links, stub, elapsed, at) = rig(linked: [], windowsPerPress: 0)
        stub.safariPid = 101
        s.options.firstCopiesPace = 1
        links.notInMenu = ["s-test"]
        let missed = hostRun { await s.safariLinked("s-test") }
        check("wake: original run remembers its own menu failure", missed == false && s.unopenable.contains("s-test"))
        stub.safariPid = 202
        check("wake: a new run can try the intended profile before core fallback", s.unopenable.isEmpty)
        let start = elapsed()
        at(start + 0.35) { links.profiles = ["s-test"] }
        let retry = hostRun { await s.safariLinked("s-test") }
        check("wake: the new Safari process gets time to connect without another menu press",
              retry == true && elapsed() - start < 1 && links.menuOpens == ["s-test"])
    }
    for reset in ["run", "names", "linked"] {
        let (s, links, stub, elapsed, _) = rig(windowsPerPress: 0)
        stub.safariPid = 101
        var reply: (@MainActor (Bool) -> Void)?
        links.deferMenuAnswer = { reply = $0 }
        _ = hostRun { await s.safariLinked("s-test", wakeIf: { elapsed() < 0.3 }) }
        if reset == "run" { stub.safariPid = 202 }
        if reset == "names" { s.profileNamesChanged() }
        if reset == "linked" {
            links.profiles.append("s-test")
            _ = hostRun { await s.safariLinked("s-test") }
            links.profiles = []
        }
        reply?(false)
        check("wake: ignore late menu failure after \(reset)", reply != nil && s.unopenable.isEmpty)
    }
    do {
        // What it was for no longer wanted (another item picked): no longer waited for, at once.
        let (s, links, _, elapsed, _) = rig()
        var ok = true
        hostRun { ok = await s.safariLinked("s-p", wakeIf: { elapsed() < 3 }) }
        check("wake: not wanted any more (another pick): no longer waited for at once, said", !ok && links.menuOpens == ["s-p"] && elapsed() >= 3 && elapsed() < 3.2
              && s.done.contains { $0.contains("no longer waited for") }, "\(elapsed()) \(s.done.suffix(2))")
    }
    do {
        // Safari not running at all (2026-11-20: quit by Margin after a failed preparation) and it doesn't start (the
        // stand-in starts nothing): not waited for, never pressed. (Started, it's waited for as usual: the hosted tests'
        // wakes below begin with no Safari running.)
        let (s, links, _, elapsed, _) = rig(runs: false)
        var ok = true
        hostRun { ok = await s.safariLinked("s-p") }
        check("wake: Safari not running and not starting: not waited for, never pressed, said", !ok && links.menuOpens.isEmpty && elapsed() < 0.2
              && s.done.contains { $0.contains("Safari isn't running") }, "\(elapsed()) \(links.menuOpens) \(s.done.suffix(2))")
    }
    do {
        // Safari quit while waited for: given up at once.
        let (s, _, stub, elapsed, at) = rig()
        at(2) { stub.runs = false }
        var ok = true
        hostRun { ok = await s.safariLinked("s-p") }
        check("wake: Safari quit while its copy was waited for: given up at once, said", !ok && elapsed() >= 2 && elapsed() < 2.2 && s.done.contains { $0.contains("Safari quit") }, "\(elapsed()) \(s.done.suffix(2))")
    }
    do {
        // A Safari just started, no copy linked yet: its own copies first; this profile's among them (a window it
        // restored): never pressed. Another's first: pressed then, at once.
        let (s, links, _, elapsed, at) = rig(linked: [])
        at(4) { links.profiles.append("s-p") }
        var ok = false
        hostRun { ok = await s.safariLinked("s-p") }
        check("wake: a Safari just started: its own copies first, this profile's among them: never pressed", ok && links.menuOpens.isEmpty && elapsed() < 4.2, "\(links.menuOpens) \(elapsed())")
        let (s2, links2, _, elapsed2, at2) = rig(linked: [])
        at2(4) { links2.profiles.append("s-default") }
        at2(9) { links2.profiles.append("s-p") }
        var ok2 = false
        hostRun { ok2 = await s2.safariLinked("s-p") }
        check("wake: a Safari just started, another profile's copy first: pressed as it linked (4 s), linked at 9 s", ok2 && links2.menuOpens == ["s-p"] && s2.done.contains { $0.contains("linked in 9.0 s") }
              && s2.done.contains { $0.contains("press 1") }, "\(links2.menuOpens) \(elapsed2()) \(s2.done)")
    }
    do {
        // A window asked of a copy not in charge (stale) whose link isn't replaced: asked again once it is, however long
        // (no fixed wait gives up on it), and not at all once it's no longer wanted.
        let (s, links, _, elapsed, at) = rig(linked: ["s-default"])
        links.staleNewWindows = 1
        links.staleReplaces = false
        links.epochs["s-default"] = "e0"
        var made: HostSafariWindow?
        at(25) { links.epochs["s-default"] = "e9" }
        hostRun { made = await s.requestSafariWindow("s-default") }
        check("wake: a stale copy's answer: asked again once its link was replaced (25 s), made", made != nil && links.asked.filter { $0.type == "newWindow" }.count == 2 && elapsed() >= 25,
              "\(links.asked.map(\.type)) \(elapsed())")
    }
}

func hostedTests() {
    let echo = Diagnostics.echo
    Diagnostics.echo = { _ in }
    defer { Diagnostics.echo = echo }
    hostedGeometryTests()
    let dataRoot = tempFolder("hosted")
    defer { try? FileManager.default.removeItem(at: dataRoot) }
    let library = Library.open(dataRoot: dataRoot, background: false)
    restoredSweepTests(library)
    preparedBrowserTests(library)
    var n = 0
    library.randomIds = { (0..<4).map { _ in n += 1; return "h\(n)x" } }

    let w = FakeHostWorld()
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    engine.options.privateRetire = 0
    let links = FakeHostedLinks()
    let session = HostedSession(library: library, engine: engine, links: links)
    session.sleep = { _ in await Task.yield() }
    let window = FakeHostedWindow(id: 1, number: FakeHostWorld.marginWindow)
    session.window = { id in id == nil || id == 1 ? window : nil }
    session.appName = { $0 == "com.apple.TextEdit" ? "TextEdit" : nil }
    engine.requestSafariWindow = { await session.requestSafariWindow($0) }
    engine.closeSafariWindow = { await session.closeSafariWindow($0, $1) }
    engine.safariFullScreen = { await session.safariFullScreen($0, $1, $2) }
    engine.safariLinked = { await session.safariLinked($0) }
    engine.onEvent = { session.hostEvent($0) }
    engine.loading = { session.loading($0) }
    engine.hostedWindow = { session.hosted($0) }
    engine.hostedTile = { session.hostedTile($0) }
    var changes = 0
    session.onChange = { changes += 1 }
    // A Safari Margin starts links its copy (the default profile's), and the copy's newWindow makes a window, on the
    // Desktop: Accessibility doesn't see it there while Margin's Space is current; its copy's setWindowState and
    // closeWindow act on it.
    var copyWindows: [Int: Int] = [:]
    links.onNewWindow = { id, _ in
        guard let pid = w.running(bundleId: "com.apple.Safari").first?.pid else { return }
        let n = w.nextWindow
        w.nextWindow += 1
        w.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop])
        w.apps[pid]?.windows.append(n)
        copyWindows[id] = n
    }
    links.onSetWindowState = { id, on in
        guard let n = copyWindows[id], let pid = w.wins[n]?.pid else { return }
        w.applyFullScreen(pid: pid, window: n, on)
    }
    links.onCloseWindow = { id in if let n = copyWindows.removeValue(forKey: id) { w.closeWindow(n) } }
    let page = CGRect(x: 260, y: 41, width: 1244, height: 933)
    func run(_ body: @escaping () async -> Void) { hostRun { await body(); await session.idle() } }

    let made = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])
    let home = (made.result as? JSONObject)?["spaceId"] as? String ?? ""

    // ---- a palette pick: an item added, its app opened in the page area ----
    run { session.openApp("com.apple.TextEdit", windowId: 1) }
    let textEdit = library.items(space: home).first { $0.value["url"] as? String == "app://com.apple.TextEdit" }
    let editItem = textEdit?.id ?? ""
    check("hosted: a palette pick: an item of the window's space, its app's name from the catalog",
          textEdit != nil && library.target(ofItem: editItem) == .app(bundleId: "com.apple.TextEdit", name: "TextEdit"), "\(library.items())")
    check("hosted: Margin's window already full screen (it always is): never asked, hosting above its own layout", window.fullScreenAsks == 0 && window.isFullScreen && window.hostings == [true], "\(window.hostings)")
    check("hosted: the engine opened the app (started with no Dock icon) and shows it", w.calls.contains("launch com.apple.TextEdit") && engine.shown == HostTarget.app("com.apple.TextEdit").id, "\(w.calls)")
    let editWindow = w.running(bundleId: "com.apple.TextEdit").first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0
    check("hosted: the engine was given the page area from Margin's own layout, and its window is there, a member of Margin's Space", engine.pageRect == page && w.bounds(window: editWindow) == page
          && w.wins[editWindow]?.member == true && w.listsMarginOnly, "\(engine.pageRect) \(String(describing: w.bounds(window: editWindow)))")
    check("hosted: the loading animation named the app while it opened, then went", window.loadings == ["TextEdit", nil], "\(window.loadings)")
    check("hosted: … with the app's bundle id for its icon (the page looks it up)", window.loadingApps == ["com.apple.TextEdit", nil], "\(window.loadingApps)")
    check("hosted: Margin's window told the app's window (it's in front of it)", window.hosted == editWindow, "\(window.hosteds)")
    // What a switch's freeze waits for (HostEngine `layoutDrawn`): the window hosting's last layout push, until its page
    // says it drew it; nothing when every one is drawn.
    window.layoutSent = 4
    window.layoutDrawnUpTo = 2
    let drawnWait = session.layoutDrawn()
    let waitedBefore = drawnWait?.drawn() ?? true
    window.layoutDrawnUpTo = 4
    check("hosted: a switch's freeze waits on the window hosting's last layout push until its page says it drew it, then nothing to wait for",
          drawnWait?.mark == 4 && !waitedBefore && drawnWait?.drawn() == true && session.layoutDrawn() == nil, "\(String(describing: drawnWait?.mark))")
    window.layoutSent = 0
    window.layoutDrawnUpTo = 0
    // A pick that changes the layout (margin-core session/screen.rs): the core's `holdScreen` holds the engine's freeze,
    // its `releaseScreen` lets go of it.
    let frozenBefore = w.frozen
    let held = int(session.port(["port": "holdScreen", "window": 1])["token"])
    let heldFrozen = w.frozen
    if let held { hostRun { await engine.releasePick(held) } }
    check("hosted: a pick's holdScreen holds the engine's freeze (a token back), let go by its release",
          !frozenBefore && held != nil && heldFrozen && !w.frozen, "\(String(describing: held))")
    check("hosted: …and that it isn't in a tile (the tiles off here: its page area can't pass the window's edge, page_slides)",
          window.tiles.last == false, "\(window.tiles)")
    check("hosted: it's the window's item shown, open", session.shown[1] == editItem && session.open[editItem]?.host == HostTarget.app("com.apple.TextEdit").id && changes > 0)
    let editNumber = session.number(ofItem: editItem)
    check("hosted: the theme's loading bar for the app's item while it opened (the page's `loading`), none once it's shown", window.loadingTabsSaid == [[editNumber], []], "\(window.loadingTabsSaid)")

    // ---- a link from another app (Margin the default browser): a new item of the window's space, refused when not http(s) ----
    let linksBefore = library.items(space: home).count
    run { session.openLink("javascript:alert(1)", windowId: 1) }
    check("hosted: a link from another app that isn't http(s): never opened", library.items(space: home).count == linksBefore)
    run { session.openLink("https://example.org/from-mail", windowId: 1) }
    check("hosted: a link from another app: an item of the window's space (no rule)",
          library.items(space: home).contains { $0.value["url"] as? String == "https://example.org/from-mail" }, "\(library.items(space: home).map { $0.value["url"] ?? "" })")

    // ---- the same app picked again: its item, no second launch ----
    run { session.openApp("com.apple.TextEdit", windowId: 1) }
    check("hosted: picked again: the item it has, nothing launched twice", library.items(space: home).filter { $0.value["url"] as? String == "app://com.apple.TextEdit" }.count == 1
          && w.calls.filter { $0 == "launch com.apple.TextEdit" }.count == 1)
    let beforeBack = links.asked.count
    run { session.navigate("goBack", windowId: 1) }
    check("hosted: goBack with an app's item shown (no profile, no tab): nothing asked", links.asked.count == beforeBack)

    // ---- a typed address (newTab): a web item, Safari started with no Dock icon, its copy's window, the tab ----
    links.profiles = ["s-default"] // (its copy links as Safari starts)
    let mark = links.asked.count
    run { _ = library.perform("newTab", ["windowId": 1, "url": "https://a.example/"]) }
    let aItem = library.items(space: home).first { $0.value["url"] as? String == "https://a.example/" }?.id ?? ""
    let safari = HostTarget.safariWindow("s-default").id
    check("hosted: newTab: Safari started with no Dock icon, its window shown", w.calls.contains("launch com.apple.Safari") && engine.shown == safari, "\(w.calls.suffix(5))")
    check("hosted: the window asked of the default profile's copy, put in full screen by it, then the item's tab in it", links.types(since: mark) == ["newWindow", "setWindowState", "hostShow"] && links.asked.last?.profile == "s-default", "\(links.types(since: mark))")
    let state = links.asked.first { $0.type == "setWindowState" }?.payload ?? [:]
    let safariWindow = copyWindows[90] ?? 0
    check("hosted: setWindowState names the copy's window, full screen, focused, with no notAfter (a slow copy still does it)", int(state["windowId"]) == 90 && state["state"] as? String == "fullscreen" && state["focused"] as? Bool == true
          && state["notAfter"] == nil, "\(state)")
    check("hosted: Safari's window never put in full screen through Accessibility", !w.calls.contains("fullScreen true \(safariWindow)") && w.wins[safariWindow]?.fullScreen == true)
    let show = links.asked.last?.payload ?? [:]
    check("hosted: hostShow names the hosted window, the item and its address", int(show["windowId"]) == 90 && show["itemId"] as? String == aItem && show["url"] as? String == "https://a.example/", "\(show)")
    check("hosted: the app shown before is parked (still full screen), Safari's window alone in Margin's Space", engine.hosts[HostTarget.app("com.apple.TextEdit").id]?.phase == .parked
          && w.wins[editWindow]?.fullScreen == true && w.inMargin == [safariWindow] && window.loadings.suffix(2) == ["Safari", nil], "\(w.inMargin) \(window.loadings)")
    check("hosted: a web item's loader: Safari's icon (the browser it opens in)", window.loadingApps.suffix(2) == ["com.apple.Safari", nil], "\(window.loadingApps)")
    let aNumber = session.number(ofItem: aItem)
    check("hosted: Safari's first open: the web item's loading bar meanwhile, none after", window.loadingTabsSaid.suffix(2) == [[aNumber], []] && session.safariTabs[aItem] == 500, "\(window.loadingTabsSaid) \(session.safariTabs)")
    session.copyLoading(profile: "s-default", windowId: 90, tabIds: [500])
    check("hosted: the copy says the hosted window's tab is loading: that item's bar", window.loadingTabs == [aNumber], "\(window.loadingTabs)")
    session.copyLoading(profile: "s-default", windowId: 3, tabIds: [500, 501])
    session.copyLoading(profile: "s-work", windowId: 90, tabIds: [])
    check("hosted: another window's (or profile's) loading changes nothing", window.loadingTabs == [aNumber], "\(window.loadingTabs)")
    session.copyLoading(profile: "s-default", windowId: 90, tabIds: [])
    check("hosted: loaded: no bar", window.loadingTabs == [], "\(window.loadingTabs)")

    // ---- a second web item of the same profile: a tab switch only ----
    let calls = w.calls.count
    let mark2 = links.asked.count
    run { _ = library.perform("newTab", ["windowId": 1, "url": "https://b.example/"]) }
    let bItem = library.items(space: home).first { $0.value["url"] as? String == "https://b.example/" }?.id ?? ""
    check("hosted: a second web item of that profile: its tab only, the engine not asked", links.types(since: mark2) == ["hostShow"] && w.calls.count == calls && session.shown[1] == bItem, "\(links.types(since: mark2)) \(w.calls.dropFirst(calls))")
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": aItem]) }
    check("hosted: back to the first: a tab switch again", links.types(since: mark2) == ["hostShow", "hostShow"] && w.calls.count == calls && session.shown[1] == aItem)

    // ---- the page's history (goBack, goForward, reload): its tab found by the copy's hostShow in its window (no pin
    // said), then the copy's own request for that tab; the engine never asked ----
    do {
        let mark = links.asked.count
        run { session.navigate("goBack", windowId: 1) }
        let asked = Array(links.asked.dropFirst(mark))
        let show = asked.first?.payload ?? [:]
        check("hosted: goBack: the item's tab by hostShow in its profile's window at its address, then goBack for the tab it answered",
              asked.map(\.type) == ["hostShow", "goBack"] && asked.allSatisfy { $0.profile == "s-default" } && int(show["windowId"]) == 90
              && show["itemId"] as? String == aItem && show["url"] as? String == "https://a.example/" && show["pinned"] == nil && show.count == 3
              && int(asked.last?.payload["tabId"]) == links.nextTab - 1 && asked.last?.payload.count == 1 && w.calls.count == calls, "\(asked.map { ($0.type, $0.payload) })")
        let mark2 = links.asked.count
        run { session.navigate("reload", windowId: nil) }
        check("hosted: reload with no window named: the front one's item", links.types(since: mark2) == ["hostShow", "reload"], "\(links.types(since: mark2))")
        let mark3 = links.asked.count
        run { session.navigate("goForward", windowId: 2) }
        check("hosted: goForward in a Margin window that isn't there: nothing asked", links.asked.count == mark3)
        links.refuse = ["hostShow"]
        run { session.navigate("goForward", windowId: 1) }
        links.refuse = []
        check("hosted: its tab not found (hostShow refused): nothing else asked", links.types(since: mark3) == ["hostShow"], "\(links.types(since: mark3))")
    }

    // ---- a tab switch its copy never answers (docs/LINK-RESILIENCE.md §1): the app picked meanwhile shown at once,
    // the switch's request cancelled through the link (the facade carrying out the core's `cancel`) ----
    do {
        links.holdShows = true
        links.onHold = { DispatchQueue.main.async { _ = library.perform("activateTab", ["windowId": 1, "tabId": editItem]) } }
        let mark = links.asked.count
        run { _ = library.perform("activateTab", ["windowId": 1, "tabId": bItem]) }
        links.holdShows = false
        links.onHold = nil
        check("hosted: a tab switch never answered: the app picked meanwhile shown, the switch's request cancelled (one cancel, the copy's)",
              links.types(since: mark) == ["hostShow"] && links.cancelled.count == 1 && session.shown[1] == editItem && engine.shown == HostTarget.app("com.apple.TextEdit").id
              && session.done.contains { $0.hasPrefix("\(bItem): overtaken while its copy was asked for its tab") } && !session.done.contains { $0.contains("wasn't shown") },
              "\(links.types(since: mark)) \(links.cancelled) \(session.done.suffix(3))")
        run { _ = library.perform("activateTab", ["windowId": 1, "tabId": aItem]) }
    }

    // ---- what the UI draws ----
    let snap = drawnState(session)
    let open = snap["openTabs"] as? JSONObject ?? [:]
    let tabs = (open["tabs"] as? JSONObject ?? [:]).values.compactMap { $0 as? JSONObject }
    let kept = open["keptTabs"] as? JSONObject ?? [:]
    let front = tabs.first { $0["active"] as? Bool == true }
    check("hosted: the open items are the window's tabs, the one shown in front, the others kept",
          tabs.count == 3 && front?["mid"] as? String == aItem && int(front?["windowId"]) == 1 && kept[aItem] == nil && kept[editItem] == nil, "\(tabs) \(kept.keys)")
    let source = LibraryWindowSource(library: library, session: session, profileSource: DataSetWindowSource(data: DataSets(root: tempFolder("hosted-profile")), library: library, pick: { nil }))
    let markSettings = links.asked.count
    run { _ = source.profileSource.perform("updateSettings", ["patch": ["sidebarPinnedOpen": false], "windowId": 1]) }
    run {} // (The core's ask, made ready by the input, goes out in the next turn.)
    check("hosted: a setting kept: the linked copy told its page features again (pageSettings: margin-core page_settings.rs)",
          links.types(since: markSettings) == ["pageSettings"], "\(links.types(since: markSettings))")
    let drawnWhole = (try? JSONSerialization.jsonObject(with: Data(source.stateText().utf8))) as? JSONObject
    check("hosted: what Margin's window is pushed: the session's state, the profile's settings and site icons spliced in",
          ((drawnWhole?["openTabs"] as? JSONObject)?["tabs"] as? JSONObject)?.count == 3 && (drawnWhole?["settings"] as? JSONObject)?["sidebarPinnedOpen"] as? Bool == false
          && drawnWhole?["favicons"] is JSONObject && (drawnWhole?["spaces"] as? [Any])?.isEmpty == false, String(source.stateText().suffix(200)))
    let bNumber = session.number(ofItem: bItem)
    let mark3 = links.asked.count
    run { _ = source.perform("activateTab", ["windowId": 1, "tabId": bNumber, "hint": ["url": "https://b.example/"]]) }
    check("hosted: a press on an open item's row (its number): that item shown", session.shown[1] == bItem && links.types(since: mark3) == ["hostShow"], "\(session.shown[1] ?? "none") \(links.types(since: mark3))")
    let searched = source.perform("search", ["windowId": 1, "query": "margin app"])
    check("hosted: a search typed in the palette: a web item at the engine's address", searched?["ok"] as? Bool == true
          && library.items(space: home).contains { ($0.value["url"] as? String)?.hasPrefix("https://www.google.com/search?") == true && ($0.value["url"] as? String)?.contains("q=margin%20app") == true })
    run {}

    // ---- an open item's row: what binds it (its pin or favorite, its own name) and its sound, as the UI takes them ----
    _ = library.perform("renameTab", ["tabId": aItem, "title": "Renamed A"])
    let faved = source.perform("addFavorite", ["windowId": 1, "tabId": session.number(ofItem: aItem), "scope": "profile:evil", "favoritesScope": "profile"])
    let favId = faved?["result"] as? String ?? ""
    check("hosted: addFavorite from the page: the scope the person's settings say (none here: global), never one the page sent",
          !favId.isEmpty && (library.liveValues("favorites")[favId] as? JSONObject)?["scope"] as? String == "global", "\(String(describing: faved))")
    func liveTab(_ item: String) -> JSONObject? {
        ((drawnState(session)["openTabs"] as? JSONObject)?["tabs"] as? JSONObject ?? [:]).values.compactMap { $0 as? JSONObject }.first { $0["mid"] as? String == item }
    }
    let aRow = liveTab(aItem)
    check("hosted: an open item's tab carries its own name and the favorite it's the tab of", aRow?["customTitle"] as? String == "Renamed A" && aRow?["favoriteId"] as? String == favId
          && aRow?["audible"] == nil && aRow?["muted"] == nil, "\(String(describing: aRow))")
    var heardChange = 0
    let beforeChange = session.onChange
    session.onChange = { heardChange += 1; beforeChange?() }
    // (The copy says an item's sound itself: hosted.ts `hostSound`, core/session/route.rs `item_sound`.)
    func sound(_ profile: String, _ audible: Bool, _ muted: Bool) {
        let msg: JSONObject = ["type": "hostSound", "itemId": aItem, "audible": audible, "muted": muted]
        session.copyMessage(browser: "safari", profile: profile, windowId: nil, text: jsonString(msg) ?? "{}")
    }
    sound("s-default", true, true)
    let playing = liveTab(aItem)
    check("hosted: its copy says its tab plays, muted: the row says so (the mini player, Unmute), the windows drawn again",
          playing?["audible"] as? Bool == true && playing?["muted"] as? Bool == true && heardChange == 1, "\(String(describing: playing)) \(heardChange)")
    sound("s-default", true, true)
    sound("s-work", false, false)
    check("hosted: …the same again, or another profile's word for it: nothing drawn again", heardChange == 1 && liveTab(aItem)?["audible"] as? Bool == true)
    sound("s-default", false, false)
    check("hosted: …stopped: no sound marks", liveTab(aItem)?["audible"] == nil && liveTab(aItem)?["muted"] == nil && heardChange == 2)
    session.onChange = beforeChange
    // (An open item's row with an empty binding: left out, the core's: library/snapshot_tests.rs.)
    // Pinned from its row (the UI's Pin Tab, by its number): the item shown stays, open, the pin's tab (sticky pins).
    if let front = session.shown[1] {
        let marked = links.asked.count
        let pinnedNow = source.perform("pinTab", ["windowId": 1, "tabId": session.number(ofItem: front)])
        run {}
        let pinId = pinnedNow?["result"] as? String ?? ""
        let row = liveTab(front)
        check("hosted: an item pinned: it stays shown and open, its tab the new pin's and in front, nothing asked of the copy",
              !pinId.isEmpty && session.shown[1] == front && session.open[front] != nil && library.items().contains { $0.id == front }
              && row?["pinnedBy"] as? String == pinId && row?["active"] as? Bool == true && links.types(since: marked).isEmpty,
              "\(String(describing: pinnedNow)) \(String(describing: row)) \(links.types(since: marked))")
        _ = source.perform("unpin", ["windowId": 1, "pinId": pinId])
        run {}
        check("hosted: …unpinned: still shown and open, Today's again (no pin binding)",
              session.shown[1] == front && session.open[front] != nil && liveTab(front)?["pinnedBy"] == nil, "\(String(describing: liveTab(front)))")
    } else { check("hosted: an item shown to pin", false) }

    let unsupported = source.perform("renameProfile", ["windowId": 1])
    check("hosted: a request the library doesn't take: refused, said to the page", unsupported?["ok"] as? Bool == false)
    check("hosted: the UI's own bookkeeping requests: answered quietly", source.perform("sidebarScroll", ["windowId": 1])?["ok"] as? Bool == true)

    // ---- the copy's pushes for its UI (UIPush.swift): the mini player's `media`, by the UI's numbers ----
    session.windowIds = { [1] }
    let png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    func lastPush() -> JSONObject? { window.pushed.last.flatMap { (try? JSONSerialization.jsonObject(with: Data($0.utf8))) as? JSONObject } }
    var pushes = window.pushed.count
    let bTab = session.safariTabs[bItem] ?? -1 // (its tab as the last hostShow answered)
    session.copyPush(profile: "s-default", windowId: 90, msg: ["type": "media", "evil": "<script>", "sources": [
        ["tabId": 500, "itemId": aItem, "url": "https://a.example/", "title": String(repeating: "S", count: 300), "subtitle": "Band", "artwork": png, "playing": true, "muted": false,
         "canPrev": true, "canNext": "yes", "updatedAt": 1700000000000.0, "pausedAt": NSNull(), "extra": ["x": 1]],
        ["tabId": 999, "itemId": "t-not-ours", "url": "https://elsewhere.example/", "title": "Not Margin's", "playing": true],
        ["tabId": bTab, "title": "By its tab", "artwork": "https://img.example/a.jpg", "playing": false, "pausedAt": 1700000000000.0],
        "not an object",
    ]])
    let media = lastPush() ?? [:]
    let sources = media["sources"] as? [JSONObject] ?? []
    check("hosted: a copy's `media` push for the window Margin hosts: to Margin's window, its tabs by the UI's numbers (one not Margin's left out), only its fields, each cut and checked",
          window.pushed.count == pushes + 1 && media["type"] as? String == "media" && media["evil"] == nil && sources.count == 2
          && int(sources[0]["tabId"]) == aNumber && sources[0]["itemId"] == nil && sources[0]["url"] == nil && sources[0]["extra"] == nil
          && (sources[0]["title"] as? String)?.count == 140 && sources[0]["artwork"] as? String == png && sources[0]["canPrev"] as? Bool == true && sources[0]["canNext"] as? Bool == false
          && sources[0]["pausedAt"] is NSNull && int(sources[1]["tabId"]) == bNumber && sources[1]["artwork"] is NSNull && num(sources[1]["pausedAt"]) == 1700000000000,
          "\(window.pushed.last ?? "none")")
    pushes = window.pushed.count
    session.copyPush(profile: "s-default", windowId: 3, msg: ["type": "media", "sources": [["tabId": 500, "itemId": aItem, "playing": true]]])
    session.copyPush(profile: "s-work", windowId: 90, msg: ["type": "media", "sources": [["tabId": 500, "itemId": aItem, "playing": true]]])
    session.copyPush(profile: "s-default", windowId: 90, msg: ["type": "peekOpen", "url": "https://x.example/"])
    session.copyPush(profile: "s-default", windowId: 90, msg: ["type": "state", "state": [:]])
    check("hosted: the person's own window's push, another profile's, and a type not passed on: nothing to Margin's window", window.pushed.count == pushes, "\(window.pushed.suffix(2))")
    session.copyPush(profile: "s-default", windowId: 90, msg: ["type": "media", "sources": [["tabId": 777, "url": "https://b.example/#t=3", "playing": true]]])
    check("hosted: a tab the session doesn't know (a copy started again, Safari's ids changed): its item found by its address; that tab kept as the item's",
          int((lastPush()?["sources"] as? [JSONObject])?.first?["tabId"]) == bNumber && session.safariTabs[bItem] == 777, "\(window.pushed.last ?? "")")
    session.copyPush(profile: "s-default", windowId: 90, msg: ["type": "toast", "text": String(repeating: "t", count: 500), "html": "<b>"])
    check("hosted: a `toast` push: its words only, cut to 140", lastPush()?["type"] as? String == "toast" && (lastPush()?["text"] as? String)?.count == 140 && lastPush()?["html"] == nil)
    // (Back as before: the item's tab as hostShow said.)
    session.copyPush(profile: "s-default", windowId: 90, msg: ["type": "media", "sources": [["tabId": bTab, "itemId": bItem, "playing": true]]])
    // The mini player's buttons: the library's mediaControl, the copy's hostMedia for the item, with its tab.
    let mediaMark = links.asked.count
    run { _ = source.perform("mediaControl", ["windowId": 1, "tabId": aNumber, "command": "toggle", "source": "tab"]) }
    let mediaAsk = links.asked.dropFirst(mediaMark).first
    check("hosted: the mini player's Play/Pause (the UI's number for the item): the copy's hostMedia for that item, its tab named", links.types(since: mediaMark) == ["hostMedia"]
          && mediaAsk?.profile == "s-default" && mediaAsk?.payload["itemId"] as? String == aItem && mediaAsk?.payload["command"] as? String == "toggle" && int(mediaAsk?.payload["tabId"]) == 500,
          "\(links.types(since: mediaMark)) \(String(describing: mediaAsk?.payload))")
    run { _ = source.perform("mediaControl", ["windowId": 1, "tabId": bNumber, "command": "next"]) }
    check("hosted: …and Next", links.asked.last?.type == "hostMedia" && links.asked.last?.payload["command"] as? String == "next" && int(links.asked.last?.payload["tabId"]) == bTab)
    let refused = source.perform("mediaControl", ["windowId": 1, "tabId": aNumber, "command": "eval"])
    run {}
    check("hosted: …a command that isn't one: refused, nothing asked", refused?["ok"] as? Bool == false && links.types(since: mediaMark).count == 2)
    check("hosted: UIPush: an empty standing push for a window no longer given it; none for an event's",
          UIPush.empty("media").map { ($0["sources"] as? [Any])?.isEmpty == true && $0["type"] as? String == "media" } == true && UIPush.empty("toast") == nil)

    // ---- the app's item again: an instant switch ----
    let setStates = links.types().filter { $0 == "setWindowState" }.count
    let loadingsBefore = window.loadings.count
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": editItem]) }
    check("hosted: the app's item again: shown by the engine at once (no loading), Safari's window parked as it is (its copy not asked)",
          engine.shown == HostTarget.app("com.apple.TextEdit").id && engine.hosts[safari]?.phase == .parked && w.wins[safariWindow]?.fullScreen == true
          && links.types().filter { $0 == "setWindowState" }.count == setStates && window.loadings.count == loadingsBefore && window.hosted == editWindow, "\(window.loadings)")

    // ---- Settings: its own tab, margin://settings (Tirth, 2026-11-20), drawn by Margin's window ----
    let textEditHost = HostTarget.app("com.apple.TextEdit").id
    // The UI's open tabs (live): each one's address and whether it's in front.
    func liveTabs() -> [(url: String, active: Bool)] {
        let tabs = ((drawnState(session)["openTabs"] as? JSONObject)?["tabs"] as? JSONObject ?? [:]).values.compactMap { $0 as? JSONObject }
        return tabs.map { ($0["url"] as? String ?? "", $0["active"] as? Bool == true) }
    }
    let itemsBefore = library.items().count
    let pushesBefore = window.pushed.count
    let asked = source.perform("openLauncher", ["windowId": 1, "settings": true])
    run {}
    let settingsItem = library.items().first { $0.value["url"] as? String == "margin://settings" }?.id ?? ""
    check("hosted: Settings asked for (the palette's, a theme's button) while an app is shown: a Settings item made in the space, shown in Margin's window: its page, the app parked, nothing hosted",
          asked?["ok"] as? Bool != false && library.items().count == itemsBefore + 1 && !settingsItem.isEmpty && session.shown[1] == settingsItem
          && session.marginPages[1] == "settings" && window.marginPage == "settings" && engine.shown == nil && engine.hosts[textEditHost]?.phase == .parked && !window.hosting
          && library.items().first { $0.id == settingsItem }?.value["title"] as? String == "Settings"
          && (library.target(ofItem: settingsItem)).map { $0 == .margin(page: "settings") } == true,
          "\(String(describing: session.shown[1])) \(String(describing: window.marginPage)) \(String(describing: engine.shown))")
    check("hosted: …no command to open the launcher's Settings pushed (Settings isn't under the search field any more)", !window.pushed.dropFirst(pushesBefore).contains { $0.contains("\"command\"") })
    check("hosted: …its row: an open tab, in front", liveTabs().contains { $0.url == "margin://settings" && $0.active })
    _ = source.perform("openLauncher", ["windowId": 1, "settings": true])
    run {}
    check("hosted: Settings asked for again: the same item shown, no second one", library.items().count == itemsBefore + 1 && session.shown[1] == settingsItem && window.marginPage == "settings")
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": editItem]) }
    check("hosted: the app's row with Settings shown: the app shown again, Margin's page gone", engine.shown == textEditHost && window.hosted == editWindow && window.hosting
          && window.marginPage == nil && session.marginPages[1] == nil && session.shown[1] == editItem)
    check("hosted: …Settings still an open tab, not in front", liveTabs().contains { $0.url == "margin://settings" && !$0.active })
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": settingsItem]) }
    check("hosted: Settings' row again: its page shown again, the app parked", window.marginPage == "settings" && session.shown[1] == settingsItem && engine.shown == nil && !window.hosting
          && engine.hosts[textEditHost]?.phase == .parked)
    let pushesArchive = window.pushed.count
    _ = source.perform("openLauncher", ["windowId": 1])
    run {}
    check("hosted: the palette's Archive with Settings shown: the launcher, nothing shown, Settings not opened", engine.shown == nil && window.marginPage == nil && session.shown[1] == nil
          && !window.pushed.dropFirst(pushesArchive).contains { $0.contains("\"settings\"") })
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": settingsItem]) }
    let archived = library.snapshot()["archive"] as? [JSONObject] ?? []
    run { _ = library.perform("closeTab", ["windowId": 1, "tabId": settingsItem]) }
    check("hosted: Settings closed (its ×, ⌘W): forgotten, not archived; its page gone; no longer an open tab", !library.items().contains { $0.id == settingsItem }
          && (library.snapshot()["archive"] as? [JSONObject] ?? []).count == archived.count && window.marginPage == nil && session.marginPages[1] == nil
          && !liveTabs().contains { $0.url == "margin://settings" }, "\(String(describing: window.marginPage)) \(liveTabs())")
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": editItem]) }
    check("hosted: …its row again: the app shown again at once", engine.shown == HostTarget.app("com.apple.TextEdit").id && window.hosted == editWindow)

    // ---- Safari and Chrome picked as apps ----
    let before = library.items().count
    run { session.openApp("com.google.Chrome", windowId: 1) }
    check("hosted: Chrome picked: not supported yet, nothing added or launched", library.items().count == before && !w.calls.contains { $0.contains("Chrome") })
    run { session.openApp("com.apple.Safari", windowId: 1) }
    check("hosted: Safari picked: a new web item in Safari (not Safari hosted as an app)", library.items().count == before + 1
          && library.items().contains { $0.value["url"] as? String == "about:blank" } && engine.shown == safari)

    let beforeOwn = library.items().count
    run { session.openApp("com.unibox.margin", windowId: 1) }
    check("hosted: Margin picked in its own palette: never hosted, a new web item with the surprise instead", library.items().count == beforeOwn + 1
          && library.items().contains { $0.value["url"] as? String == HostedSession.ownAppSurprise } && !engine.isHosted(HostTarget.app("com.unibox.margin").id))

    // ---- the page area moved (another theme): the one shown placed again, with the loading animation ----
    window.layout.left = 300
    let moved = window.hostedPlacement
    let loadingsNow = window.loadings.count
    session.pageRectChanged(window)
    session.pageRectChanged(window) // (a burst of layouts: taken once)
    run {}
    check("hosted: the page area changed: the engine told, Safari's window placed there again, the loading animation meanwhile", moved?.page.minX == 300 && engine.pageRect == moved?.page
          && w.bounds(window: safariWindow) == moved?.page && Array(window.loadings.dropFirst(loadingsNow)) == ["Safari", nil] && w.listsMarginOnly,
          "\(String(describing: moved)) \(engine.pageRect) \(window.loadings)")

    // ---- closing ----
    let mark4 = links.asked.count
    run { _ = library.perform("closeTab", ["windowId": 1, "tabId": aItem]) }
    // (Its tab closed by its copy once what comes next is shown: the next tab's show asked first.)
    let closeAsks = links.types(since: mark4)
    check("hosted: a web item closed: its tab closed by its copy after the next one's show, archived", closeAsks.filter { $0 == "hostClose" }.count == 1
          && closeAsks.lastIndex(of: "hostShow").map { $0 < closeAsks.firstIndex(of: "hostClose")! } != false && session.open[aItem] == nil
          && library.items().allSatisfy { $0.id != aItem } && (library.values["archive"] as? JSONObject ?? [:]).count >= 1, "\(closeAsks)")
    run { _ = library.perform("closeTab", ["windowId": 1, "tabId": editItem]) }
    check("hosted: an app item closed: out of the engine's hosts at once (the rest of its close in the background)", !engine.isHosted(HostTarget.app("com.apple.TextEdit").id))
    hostRun { await engine.closesOver() }
    check("hosted: an app item closed: the engine closes its app (quit, Margin started it)", !engine.isHosted(HostTarget.app("com.apple.TextEdit").id) && w.running(bundleId: "com.apple.TextEdit").isEmpty && !engine.closingInBackground)
    for item in library.items().map(\.id) where session.open[item] != nil { run { _ = library.perform("closeTab", ["windowId": 1, "tabId": item]) } }
    let closeMark = links.asked.count
    run { await engine.close(safari) }
    session.hostEvent(.closed(safari))
    check("hosted: Safari's window closed by its copy before the Safari Margin started is quit", links.types(since: closeMark).contains("closeWindow") && w.wins[safariWindow] == nil && engine.leftSafariWindows.isEmpty, "\(links.types(since: closeMark))")
    run {}
    check("hosted: nothing hosted any more: Margin's window its launcher again", window.hostings.last == false && session.hostingWindow == nil && !engine.hasHosts, "\(window.hostings) \(engine.hosts.keys) \(engine.launched) \(w.calls.suffix(8))")
    check("hosted: the Safari window Margin started quit with Safari, nothing left in Margin's Space", w.running(bundleId: "com.apple.Safari").isEmpty && w.inMargin.isEmpty && w.listsMarginOnly, "\(w.inMargin)")

    // ---- macOS took Margin's window out of full screen while hosting: the app parked at once, back with Margin ----
    run { session.openApp("com.apple.TextEdit", windowId: 1) }
    let wasHosting = session.hostingWindow == 1 && window.hosting
    let editId = HostTarget.app("com.apple.TextEdit").id
    let editNow = w.running(bundleId: "com.apple.TextEdit").first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0
    let editItemNow = session.shown[1]
    session.leavingFullScreen(window)
    window.isFullScreen = false
    w.marginLeavesFullScreen() // (macOS: Margin's window on the Desktop, its Space left with the member in it)
    session.leftFullScreen(window)
    hostRun { await engine.parkShown(why: "the test's") } // (after the session's own ask)
    run {}
    check("hosted: Margin's window out of full screen while hosting: nothing shown in it, the item kept to show again", wasHosting && !window.hosting && session.hostingWindow == nil
          && session.shown[1] == nil && session.resume[1] == editItemNow && editItemNow != nil)
    check("hosted: … the app parked at once, still full screen, in a private Space; Margin's old Space destroyed", engine.shown == nil && engine.hosts[editId]?.phase == .parked
          && w.wins[editNow]?.fullScreen == true && w.wins[editNow]?.priv != nil && w.tiles[FakeHostWorld.marginSpace] == nil && w.destroyedWithWindows == 0, "\(w.tiles) \(String(describing: w.wins[editNow]))")
    // Margin's window goes straight back into full screen (MarginWindowController), and the session hosts it again.
    window.isFullScreen = true
    w.marginEntersFullScreen()
    session.enteredFullScreen(window)
    run {}
    check("hosted: Margin's window back in full screen: the item it showed hosted again, in its Space, at once",
          window.hosting && engine.shown == editId && w.spaces(window: editNow) == [FakeHostWorld.marginSpace] && session.shown[1] == editItemNow && session.resume.isEmpty
          && window.hosted == editNow && w.listsMarginOnly, "\(session.done.suffix(4))")
    // ---- a profile with no window: woken through Safari's menu, its waking window closed after Margin's is made ----
    do {
        let woken = FakeHostedLinks()
        woken.wakes = ["s-quiet"]
        let s2 = HostedSession(library: library, engine: engine, links: woken)
        s2.sleep = { _ in await Task.yield() }
        s2.options.firstCopiesPace = 0
        var linked = false
        var made: HostSafariWindow?
        hostRun { linked = await s2.safariLinked("s-quiet"); made = await s2.requestSafariWindow("s-quiet") }
        check("hosted: a profile with no window is woken once through Safari's menu", woken.menuOpens == ["s-quiet"], "\(woken.menuOpens)")
        check("hosted: then linked, its window made, the waking window closed", linked && made != nil && woken.asked.map(\.type) == ["newWindow", "closeWindow"]
              && int(woken.asked.last?.payload["windowId"]) == 77, "\(woken.asked.map(\.type))")
        // (2026-11-17 real-apps: a copy not in charge answered "a newer copy of Margin is running" and the open failed.)
        let stale = FakeHostedLinks()
        stale.profiles = ["s-default"]
        stale.staleNewWindows = 1
        let s4 = HostedSession(library: library, engine: engine, links: stale)
        s4.sleep = { _ in await Task.yield() }
        var madeAgain: HostSafariWindow?
        hostRun { madeAgain = await s4.requestSafariWindow("s-default") }
        check("hosted: a window asked of a copy not in charge (stale): asked again once another copy's link replaced it, made",
              madeAgain != nil && stale.asked.filter { $0.type == "newWindow" }.count == 2, "\(stale.asked.map(\.type))")
    }
    safariWakeTests(library)
    // (The sessions made since over the same library had its requests: this one takes them again.)
    session.takeLibraryRequests()
    // ---- an app that can't go full screen (window mode): above Margin's own layout, kept below its window ----
    do {
        let ftId = HostTarget.app("com.apple.FaceTime").id, editId = HostTarget.app("com.apple.TextEdit").id
        run { session.openApp("com.apple.FaceTime", windowId: 1) }
        let ftItem = library.items(space: home).first { $0.value["url"] as? String == "app://com.apple.FaceTime" }?.id ?? ""
        let ftPid = w.running(bundleId: "com.apple.FaceTime").first?.pid ?? 0
        let ftWindow = w.apps[ftPid]?.windows.first ?? 0
        check("hosted window mode: FaceTime picked: shown in window mode, its window at Margin's own page area", engine.shown == ftId && engine.mode(of: ftId) == .window
              && w.bounds(window: ftWindow) == window.hostedPlacement?.page && session.shown[1] == ftItem, "\(session.done.suffix(4))")
        check("hosted window mode: Margin's window told FaceTime's window; TextEdit parked", window.hosted == ftWindow && engine.hosts[editId]?.phase == .parked, "\(window.hosteds)")
        session.pagePressed(window)
        hostRun { for _ in 0..<5 { await Task.yield() } }
        check("hosted window mode: a press in the page area around it: FaceTime given the keyboard (activated, raised)", w.calls.contains("activate \(ftPid) \(ftWindow)"), "\(w.calls.suffix(3))")

        // to the full-screen app, and back: both instant
        let editNowItem = library.items().first { $0.value["url"] as? String == "app://com.apple.TextEdit" }?.id ?? ""
        run { _ = library.perform("activateTab", ["windowId": 1, "tabId": editNowItem]) }
        check("hosted window mode → full screen: TextEdit back in Margin's Space, Margin's window told its window", engine.shown == editId && window.hosted == editNow && engine.hosts[ftId]?.phase == .parked, "\(window.hosteds) \(session.done.suffix(4))")
        run { _ = library.perform("activateTab", ["windowId": 1, "tabId": ftItem]) }
        check("hosted full screen → window mode: FaceTime shown again, Margin's window told its window", engine.shown == ftId && window.hosted == ftWindow
              && w.bounds(window: ftWindow) == window.hostedPlacement?.page && w.inMargin == [ftWindow], "\(session.done.suffix(4))")

        // the page area moves (another theme): placed again by Accessibility, not parked
        let moves = w.calls.filter { $0.hasPrefix("move \(ftWindow) ") }.count
        window.layout.left = 240
        session.pageRectChanged(window)
        run {}
        check("hosted window mode: the page area moved: FaceTime placed there again, never parked for it", w.bounds(window: ftWindow) == window.hostedPlacement?.page && window.hostedPlacement?.page.minX == 240
              && w.calls.filter { $0.hasPrefix("move \(ftWindow) ") }.count == moves, "\(String(describing: w.bounds(window: ftWindow)))")

        // closed: its frame back, then quit
        run { _ = library.perform("closeTab", ["windowId": 1, "tabId": ftItem]) }
        check("hosted window mode: FaceTime's item closed: its frame given back before it was quit", w.frameAtQuit["com.apple.FaceTime"] == FakeHostWorld.defaultFrame && w.running(bundleId: "com.apple.FaceTime").isEmpty
              && w.saved["com.apple.FaceTime"] == FakeHostWorld.defaultFrame, "\(String(describing: w.frameAtQuit))")
        window.layout.left = 300
    }
    // ---- a space's Safari profile Margin can't open (its name unknown, no folder grant): the default profile's window,
    // said; moved into its own once Safari's names are read (2026-11-19: it stayed in the default profile's window) ----
    do {
        links.notInMenu = ["s-own"]
        links.wakes.insert("s-own")
        let added = library.perform("addItem", ["windowId": 1, "url": "https://own.example/", "front": true, "target": ItemTarget.web(browser: "safari", profile: "s-own").json])
        let own = (added.result as? JSONObject)?["tabId"] as? String ?? ""
        let pushes = window.pushed.count
        run { await session.show(own, url: nil, target: nil, windowId: 1) }
        check("hosted: a profile Margin can't open: its item shown in the default profile's window, the note said", !own.isEmpty && session.open[own]?.profile == "s-default" && session.shown[1] == own
              && window.pushed.dropFirst(pushes).contains { $0.contains("safari-profile") }, "\(String(describing: session.open[own])) \(session.done.suffix(3))")
        links.notInMenu = []
        let mark = links.asked.count
        session.profileNamesChanged()
        run {}
        let asked = links.asked.dropFirst(mark).map { "\($0.profile) \($0.type)" }
        check("hosted: …Safari's names read (the folder allowed): its tab closed in the default profile's window, shown in its own",
              session.open[own]?.profile == "s-own" && session.shown[1] == own && asked.first == "s-default hostClose" && asked.contains("s-own hostShow")
              && engine.shown == HostTarget.safariWindow("s-own").id, "\(asked) \(String(describing: session.open[own])) \(session.done.suffix(4))")
        let again = links.asked.count
        session.profileNamesChanged()
        run {}
        check("hosted: …read again: nothing more moved", links.asked.count == again, "\(links.asked.dropFirst(again).map(\.type))")
    }
    run { await engine.quitAll() }

    // ---- Margin's window found windowed anyway (it never should be): asked once more; it won't: nothing hosted ----
    window.isFullScreen = false
    window.goesFullScreen = false
    session.options.fullScreenWait = 0.2
    let launches = w.calls.filter { $0.hasPrefix("launch") }.count
    let asks = window.fullScreenAsks
    run { session.openApp("com.apple.Notes", windowId: 1) }
    check("hosted: Margin's window not in full screen (a safety check): asked once, it didn't go: nothing opened", w.calls.filter { $0.hasPrefix("launch") }.count == launches && !engine.hasHosts
          && window.fullScreenAsks == asks + 1 && session.done.contains { $0.contains("it always is while hosting is on") })
    window.goesFullScreen = true
    window.isFullScreen = true

    hostedShellTests()
    hostedKeysFromSettingsTests()
    sidebarResizeTests()
    liveSidebarResizeTests()
    hostedFrontTests()
    hostedResumeTests()
    hostedSupersedeTests()
}

// At launch, the item the window showed last (HostedSession.resumeLast): the library, with an item selected in the
// window's space, a new session and engine as after a relaunch, and a stand-in Margin window not yet in full screen.
// Hosting and the loader are said as the window is made (before its page's hello); the show itself waits for the
// window; nothing selected, or a second window: the launcher as before; a show that fails: the launcher.
func hostedResumeTests() {
    let root = tempFolder("hosted-resume")
    defer { try? FileManager.default.removeItem(at: root) }
    let library = Library.open(dataRoot: root, background: false)
    func launch(fails: Set<String> = [], links: FakeHostedLinks = FakeHostedLinks()) -> (FakeHostWorld, HostEngine, HostedSession, FakeHostedWindow, (@escaping () async -> Void) -> Void) {
        let w = FakeHostWorld()
        w.fail = fails
        let engine = HostEngine(system: w, marker: nil, pid: 1)
        engine.options.privateRetire = 0
        let session = HostedSession(library: library, engine: engine, links: links)
        session.sleep = { _ in await Task.yield() }
        session.appName = { $0 == "com.apple.Notes" ? "Notes" : nil }
        session.options.preparesBrowser = false // (the resume alone: the start's browser below, "the start")
        let window = FakeHostedWindow(id: 1, number: FakeHostWorld.marginWindow)
        session.window = { id in id == nil || id == 1 ? window : nil }
        // (A Safari Margin starts: its copy's newWindow makes a window on the Desktop, its setWindowState acts on it.)
        engine.requestSafariWindow = { await session.requestSafariWindow($0) }
        engine.closeSafariWindow = { await session.closeSafariWindow($0, $1) }
        engine.safariFullScreen = { await session.safariFullScreen($0, $1, $2) }
        engine.safariLinked = { await session.safariLinked($0) }
        var copyWindows: [Int: Int] = [:]
        links.onNewWindow = { id, _ in
            guard let pid = w.running(bundleId: "com.apple.Safari").first?.pid else { return }
            let n = w.nextWindow
            w.nextWindow += 1
            w.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop])
            w.apps[pid]?.windows.append(n)
            copyWindows[id] = n
        }
        links.onSetWindowState = { id, on in
            guard let n = copyWindows[id], let pid = w.wins[n]?.pid else { return }
            w.applyFullScreen(pid: pid, window: n, on)
        }
        links.onCloseWindow = { id in if let n = copyWindows.removeValue(forKey: id) { w.closeWindow(n) } }
        engine.onEvent = { session.hostEvent($0) }
        engine.loading = { session.loading($0) }
        engine.hostedWindow = { session.hosted($0) }
        return (w, engine, session, window, { body in hostRun { await body(); await session.idle() } })
    }
    _ = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])

    // ---- nothing selected in the window's space: the launcher, as before ----
    do {
        let (w, engine, session, window, run) = launch()
        session.resumeLast(window)
        run {}
        check("resume: nothing selected in the window's space: nothing hosted, the launcher", !window.hosting && window.showings.isEmpty && engine.shown == nil && w.calls.isEmpty && session.resuming == nil)
        // (An app used in it, as a first run of Margin: selected from now on.)
        run { session.openApp("com.apple.Notes", windowId: 1) }
        check("resume: an app picked and shown: the item selected in its space", engine.shown == HostTarget.app("com.apple.Notes").id
              && library.items().contains { $0.value["url"] as? String == "app://com.apple.Notes" && $0.value["selected"] as? Bool == true }, "\(library.items().map { $0.value })")
        run { await engine.quitAll() }
    }
    let item = library.items().first { $0.value["url"] as? String == "app://com.apple.Notes" }?.id ?? ""
    check("resume: MarginResumeLast: on unless it's set to NO", HostedSession.resumesLast(setting: nil) && HostedSession.resumesLast(setting: true) && !HostedSession.resumesLast(setting: false) && HostedSession.resumesLast(setting: "x"))

    // ---- Margin opened again: that item, behind the loader from the window's making ----
    do {
        let (w, engine, session, window, run) = launch()
        window.isFullScreen = false // (just made: not in full screen yet, its page not loaded)
        session.resumeLast(window)
        check("resume: as the window is made (before its page loads): hosting, the loader with the item's name at once (known to be slow: no grace), its row in front; nothing launched until the window is up",
              window.hosting && window.showings == ["Notes"] && window.slowShowings == ["Notes"] && session.requested[1] == item && session.resuming == 1 && session.hostingWindow == 1
              && !w.calls.contains { $0.hasPrefix("launch") } && (drawnState(session)["openTabs"] as? JSONObject).flatMap { ($0["tabs"] as? JSONObject)?.values.first as? JSONObject }?["active"] as? Bool == true,
              "\(window.showings) \(window.slowShowings) \(String(describing: session.requested[1]))")
        check("resume: … with the app's bundle id for the loader's icon", window.showingApps == ["com.apple.Notes"], "\(window.showingApps)")
        // (Something that settles hosting meanwhile, an engine event: the loader stays.)
        session.hostEvent(.parked(HostID(raw: "app:none")))
        hostRun { await Task.yield(); return true }
        check("resume: hosting kept while its item is on its way (nothing shown yet isn't the launcher)", window.hosting && window.showing == "Notes")
        window.isFullScreen = true
        run {}
        let notes = w.running(bundleId: "com.apple.Notes").first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0
        check("resume: once Margin's window is in full screen with its page area: the item's app opened and shown at the page area, its item the one shown; the loader cleared; no launcher in between",
              engine.shown == HostTarget.app("com.apple.Notes").id && w.bounds(window: notes) == window.hostedPlacement?.page && session.shown[1] == item && session.requested[1] == nil
              && window.showing == nil && window.hosted == notes && window.hostings == [true] && session.resuming == nil, "\(session.done.suffix(4)) \(window.hostings)")
        // A second window later in the run (⌘N): not its business.
        let second = FakeHostedWindow(id: 2, number: 77)
        session.resumeLast(second)
        check("resume: only the first window of a run: a second one opens on the launcher", !second.hosting && second.showings.isEmpty && session.hostingWindow == 1)
        run { await engine.quitAll() }
    }

    // ---- Margin's window not in full screen in time: the launcher for now, the item once the window is ----
    do {
        let (w, engine, session, window, run) = launch()
        session.options.prepareWindowWait = 0.2
        window.isFullScreen = false
        session.resumeLast(window)
        run {}
        let waited = !window.hosting && window.hostings == [true, false] && engine.shown == nil && session.requested[1] == nil && session.resuming == nil && !w.calls.contains { $0.hasPrefix("launch") }
        window.isFullScreen = true
        session.enteredFullScreen(window)
        run {}
        check("resume: Margin's window not in full screen in time: the launcher for now, nothing launched; its item shown once the window is in full screen",
              waited && engine.shown == HostTarget.app("com.apple.Notes").id && session.shown[1] == item && window.hosting, "waited \(waited) \(window.hostings) \(session.done.suffix(4))")
        run { await engine.quitAll() }
    }

    // ---- its app can't be opened: the launcher, the item kept ----
    do {
        let (w, engine, session, window, run) = launch(fails: ["launch"])
        session.resumeLast(window)
        run {}
        check("resume: the item's show fails (its app doesn't start): the launcher again, nothing left pending, the item still in the library",
              !window.hosting && window.hostings == [true, false] && window.showing == nil && engine.shown == nil && session.requested[1] == nil && session.resuming == nil
              && library.items().contains { $0.id == item }, "\(window.hostings) \(session.done.suffix(3)) \(w.calls.suffix(3))")
    }

    // ---- turned off: the launcher ----
    do {
        let (_, _, session, window, run) = launch()
        session.options.resumesLast = false
        session.resumeLast(window)
        run {}
        check("resume: off: nothing at launch", !window.hosting && window.showings.isEmpty)
    }

    // ---- something else picked while Margin's window is still on its way: that, at once; the last item never opened ----
    do {
        let (w, engine, session, window, run) = launch()
        window.isFullScreen = false
        var sleeps = 0 // (the session's waits, counted: the 30 s for Margin's window is 600 of them)
        session.sleep = { _ in sleeps += 1; await Task.yield() }
        session.resumeLast(window)
        run { session.openApp("com.apple.TextEdit", windowId: 1) }
        check("resume: another item picked while Margin's window isn't up yet: the wait for the last one ends at once (not sat out: \(sleeps) looks, of 600), the picked one shown, the last one's app never started",
              engine.shown == HostTarget.app("com.apple.TextEdit").id && session.done.contains { $0.contains("\(item): not shown") && $0.contains("asked for since") } && sleeps < 100
              && w.running(bundleId: "com.apple.Notes").isEmpty && session.resuming == nil && window.hosting, "\(sleeps) \(session.done.suffix(5))")
        run { await engine.quitAll() }
    }

    // ---- a web item last: the loader with its title while its browser starts (nothing made ready yet), then its window and tab ----
    do {
        let links = FakeHostedLinks()
        links.profiles = ["s-default"] // (its copy links as Safari starts)
        let (_, engine, _, _, run) = launch(links: links)
        run { _ = library.perform("newTab", ["windowId": 1, "url": "https://last.example/", "title": "Last page"]) }
        run { await engine.quitAll() }
    }
    do {
        let page = library.items().first { $0.value["url"] as? String == "https://last.example/" }
        let links = FakeHostedLinks()
        links.profiles = ["s-default"]
        let (w, engine, session, window, run) = launch(links: links)
        window.isFullScreen = false
        session.resumeLast(window)
        let atOnce = window.hosting && window.slowShowings == ["Last page"] && session.requested[1] == page?.id && w.calls.isEmpty && links.asked.isEmpty
        window.isFullScreen = true
        run {}
        let safari = HostTarget.safariWindow("s-default").id
        let shows = links.asked.filter { $0.type == "hostShow" }
        check("resume: a web item last: the loader with its title as the window is made, nothing started yet; then its browser started (no window was made ready: the loader stays for all of it), its window shown with the item's tab, no launcher in between",
              page?.value["selected"] as? Bool == true && atOnce && w.calls.contains("launch com.apple.Safari") && engine.shown == safari && session.shown[1] == page?.id
              && shows.count == 1 && shows.first?.payload["itemId"] as? String == page?.id && window.showing == nil && window.hostings == [true] && session.resuming == nil,
              "at once \(atOnce) \(window.slowShowings) \(session.done.suffix(4)) \(window.hostings)")
        run { await engine.quitAll() }
    }

    for cancel in [false, true] {
        let links = FakeHostedLinks()
        links.profiles = []
        let (w, engine, session, window, run) = launch(links: links)
        engine.options.processPlacement = true
        engine.options.tiles = false
        w.launchWindows = 0
        session.options.preparesBrowser = true
        window.isFullScreen = false
        session.resumeLast(window)
        hostRun { await session.startSafariDuringEntry(window, host: engine) }
        let early = w.running(bundleId: safariIdentifier).first
        check("resume: Safari starts hidden while the first window enters full screen, no browser window requested",
              early != nil && early.map { w.isHidden(pid: $0.pid) == true } == true &&
              links.asked.isEmpty && engine.shown == nil, "\(w.calls) \(session.done.suffix(3))")
        if cancel {
            session.requested = [:]
        } else {
            links.profiles = ["s-default"]
            window.isFullScreen = true
        }
        run { session.preparationOver() }
        hostRun { for _ in 0..<20 { await Task.yield() } }
        if cancel {
            check("resume: a superseded early launch is released", w.running(bundleId: safariIdentifier).isEmpty && links.asked.isEmpty)
        } else {
            check("resume: the normal open takes that launch once and keeps it",
                  w.calls.filter { $0 == "launch com.apple.Safari" }.count == 1 &&
                  links.asked.filter { $0.type == "newWindow" }.count == 1 &&
                  early.map { w.isHidden(pid: $0.pid) == false } == true && engine.shown == HostTarget.safariWindow("s-default").id,
                  "\(w.calls.suffix(12)) \(session.done.suffix(5))")
        }
        run { await engine.quitAll() }
    }

    // ---- Settings last (its own tab, margin://settings): drawn again from the window's first frame, nothing hosted ----
    do {
        let (_, engine, _, window, run) = launch()
        run { _ = library.perform("openMarginPage", ["windowId": 1, "page": "settings"]) }
        check("resume: (Settings opened: its item selected in the space, its page in Margin's window)", window.marginPage == "settings" && engine.shown == nil)
        run { await engine.quitAll() }
    }
    let settingsLast = library.items().first { $0.value["url"] as? String == "margin://settings" }?.id ?? ""
    do {
        let (w, engine, session, window, run) = launch()
        window.isFullScreen = false // (just made)
        engine.options.processPlacement = true
        session.options.preparesBrowser = true
        session.resumeLast(window)
        hostRun { await session.startSafariDuringEntry(window, host: engine) }
        check("resume: Settings last: its page at once as the window is made, the one shown, no hosting, no loader, nothing launched",
              !settingsLast.isEmpty && window.marginPage == "settings" && session.shown[1] == settingsLast && !window.hosting && window.showings.isEmpty
              && session.hostingWindow == nil && session.resuming == nil && w.calls.isEmpty, "\(String(describing: window.marginPage)) \(window.showings) \(session.done.suffix(3))")
        run {}
        check("resume: …and its row an open tab in front", (drawnState(session)["openTabs"] as? JSONObject).flatMap { ($0["tabs"] as? JSONObject)?.values.compactMap { $0 as? JSONObject } }?
              .contains { $0["url"] as? String == "margin://settings" && $0["active"] as? Bool == true } == true)
        run { await engine.quitAll() }
    }
    do {
        let (w, engine, session, window, run) = launch()
        session.options.preparesBrowser = true
        session.resumeLast(window)
        let screen = session.startupShown
        run {}
        check("start: Settings last, the browser still being made ready: its page at once, no start screen (it needs no browser: docs/LINK-RESILIENCE.md §2), nothing launched",
              !screen && window.slowShowings.isEmpty && window.marginPage == "settings" && session.shown[1] == settingsLast && !window.hosting && engine.shown == nil
              && session.resuming == nil && !w.calls.contains { $0.hasPrefix("launch") }, "\(window.slowShowings) \(String(describing: window.marginPage)) \(session.done.suffix(4))")
        run { await engine.quitAll() }
    }
    _ = library.perform("removeItem", ["tabId": settingsLast])

    // ---- the start (Tirth, 2026-11-18; 2026-11-24, docs/LINK-RESILIENCE.md §2): only what the item shown last needs is
    // waited for: an app nothing, a web item its profile's preparation, behind "Getting you started" ----
    let notes = library.items().first { $0.value["url"] as? String == "app://com.apple.Notes" }?.id ?? ""
    if notes.isEmpty { check("start: Notes is an item", false) }
    _ = library.perform("activateTab", ["windowId": 1, "tabId": notes])
    do {
        let (w, engine, session, window, run) = launch()
        session.options.preparesBrowser = true
        window.isFullScreen = true
        session.resumeLast(window)
        let first = window.slowShowings, screen = session.startupShown
        run {}
        check("start: an app last, the browser not ready: no \"Getting you started\" (it needs no browser), its name at once, then the item shown",
              first == ["Notes"] && !screen && w.calls.contains { $0.hasPrefix("launch com.apple.Notes") } && engine.shown == HostTarget.app("com.apple.Notes").id
              && session.resuming == nil && window.showing == nil && !session.startupShown, "first \(first) all \(window.slowShowings) shown \(String(describing: engine.shown))")
        run { await engine.quitAll() }
    }
    // (A web item last: held until the browser is ready, behind its own loader (no start screen since 2026-12-10, Tirth: "we
    // shouldn't show the full screen loader"); past its limit, its loader says Safari is slow, Margin usable meanwhile.)
    let lastPage = library.items().first { $0.value["url"] as? String == "https://last.example/" }?.id ?? ""
    if lastPage.isEmpty { check("start: the web page is an item", false) }
    _ = library.perform("activateTab", ["windowId": 1, "tabId": lastPage])
    let safariHost = HostTarget.safariWindow("s-default").id
    func linked() -> FakeHostedLinks {
        let links = FakeHostedLinks()
        links.profiles = ["s-default"] // (its copy links as Safari starts)
        return links
    }
    func spin(_ run: (@escaping () async -> Void) -> Void, _ done: () -> Bool) -> Bool {
        let until = Date().addingTimeInterval(3)
        while !done(), Date() < until { run {}; RunLoop.main.run(until: Date().addingTimeInterval(0.02)) }
        return done()
    }
    do {
        let (_, engine, session, window, run) = launch(links: linked())
        session.options.preparesBrowser = true
        session.options.startupWait = 0.05
        window.isFullScreen = true
        session.resumeLast(window)
        // (The preparation never says it's over.)
        let held = spin(run) { window.copySlows == [true] }
        check("start: a web item last, its browser not ready within its limit: its own loader says Safari is slow; no start screen, Margin usable; the item NOT shown on its own",
              held && window.stuck == nil && engine.shown == nil && !session.startupShown && window.slowShowings == ["Last page"],
              "\(window.copySlows) \(String(describing: engine.shown)) \(window.slowShowings)")
        // (Tirth, 2026-11-23: held up, it re-checks only on events: no looks, nothing wakes while it's idle.)
        var looks = 0
        let sleep = session.sleep
        session.sleep = { looks += 1; await sleep($0) }
        for _ in 0..<10 { run {}; RunLoop.main.run(until: Date().addingTimeInterval(0.01)) }
        check("start: held up and idle: nothing wakes (no look, no timer)", looks == 0 && window.copySlows == [true], "\(looks) looks")
        session.sleep = sleep
        // (The start screen's choices: there's none; they do nothing.)
        session.startupRetry()
        session.startupSkip()
        run {}
        check("start: no start screen: its choices do nothing", session.startupRetries == 0 && engine.shown == nil && session.resuming != nil)
        run { await engine.quitAll() }
    }
    do {
        let (_, engine, session, window, run) = launch(links: linked())
        session.options.preparesBrowser = true
        session.options.startupWait = 0.05
        window.isFullScreen = true
        session.resumeLast(window)
        _ = spin(run) { window.copySlows == [true] }
        session.preparationOver()
        let ready = spin(run) { engine.shown == safariHost && session.resuming == nil }
        check("start: held up, then the browser ready after all: its loader's words gone, the item shown", ready && !session.startupShown
              && window.copySlows.prefix(2) == [true, false] && window.stucks.isEmpty && session.shown[1] == lastPage, "\(window.copySlows)")
        run { await engine.quitAll() }
    }
    do {
        let (_, engine, session, window, run) = launch()
        session.options.preparesBrowser = true
        session.options.resumesLast = false
        window.isFullScreen = true
        session.resumeLast(window)
        let screen = session.startupShown
        run {}
        check("start: the item shown last not shown again (MarginResumeLast NO): the launcher at once, no start screen (nothing shown needs the browser)",
              !screen && !session.startupShown && window.slowShowings.isEmpty && engine.shown == nil && !window.hosting && session.resuming == nil, "\(window.slowShowings) \(window.hostings)")
        run { await engine.quitAll() }
    }
    _ = library.perform("activateTab", ["windowId": 1, "tabId": notes]) // (Notes the item shown last again, for the tests after)
    // ---- an item in another Margin window (Tirth, 2026-11-18): its card there, the item back when that window's in front ----
    do {
        let (w, engine, session, window, run) = launch()
        window.isFullScreen = true
        let second = FakeHostedWindow(id: 2, number: 77)
        second.isFullScreen = true
        w.wins[77] = FakeHostWorld.Win(pid: 1, spaces: [FakeHostWorld.marginSpace]) // (a second Margin window, in Margin's Space)
        session.window = { id in id == nil || id == 1 ? window : id == 2 ? second : nil }
        run { session.openApp("com.apple.Notes", windowId: 1) }
        let notesShown = engine.shown == HostTarget.app("com.apple.Notes").id && session.hostingWindow == 1
        run { session.openApp("com.apple.TextEdit", windowId: 2) }
        check("elsewhere: an app opened in a second Margin window: hosted there, the first window's item kept as its card (faded: \"Notes is in another window. Click to show it here.\"), not the launcher",
              notesShown && engine.shown == HostTarget.app("com.apple.TextEdit").id && session.hostingWindow == 2 && window.elsewhere == "Notes" && window.elsewhereApp == "com.apple.Notes"
              && !window.hosting && second.elsewhere == nil && session.elsewhere[1] != nil, "\(String(describing: engine.shown)) \(String(describing: window.elsewhere)) \(session.elsewhere)")
        session.focused(1)
        run {}
        check("elsewhere: the first window brought in front: its item hosted there again (the app's one window follows the window in use), the second window's item its card now",
              engine.shown == HostTarget.app("com.apple.Notes").id && session.hostingWindow == 1 && window.elsewhere == nil && second.elsewhere != nil && session.elsewhere[2] != nil && session.elsewhere[1] == nil,
              "\(String(describing: engine.shown)) \(String(describing: second.elsewhere)) \(session.elsewhere)")
        // (Bug of 2026-11-20: its card cleared before it hosted again: the launcher drawn between the card and the loader.)
        check("elsewhere: its card cleared only once it hosts again: from the card straight to the loader, never its launcher in between",
              window.elsewhereClears == [true], "\(window.elsewhereClears)")
        session.focused(1)
        run {}
        check("elsewhere: in front again with its item already there: nothing more", engine.shown == HostTarget.app("com.apple.Notes").id && session.hostingWindow == 1)
        run { await engine.quitAll() }
        _ = library.perform("activateTab", ["windowId": 1, "tabId": notes]) // (Notes the item shown last again, for the tests after)
    }
    // ---- a Margin window closed (its close button): only that window goes, its items stay open (Tirth, 2026-11-20) ----
    do {
        let (w, engine, session, window, run) = launch()
        window.isFullScreen = true
        let second = FakeHostedWindow(id: 2, number: 77)
        second.isFullScreen = true
        w.wins[77] = FakeHostWorld.Win(pid: 1, spaces: [FakeHostWorld.marginSpace])
        var secondOpen = true
        session.window = { id in id == nil || id == 1 ? window : id == 2 && secondOpen ? second : nil }
        let notesId = HostTarget.app("com.apple.Notes").id, editId = HostTarget.app("com.apple.TextEdit").id
        run { session.openApp("com.apple.Notes", windowId: 1) }
        run { session.openApp("com.apple.TextEdit", windowId: 2) }
        let before = engine.shown == editId && session.hostingWindow == 2 && window.elsewhere == "Notes"
        // Closing the window that hosts: what it shows parked first (its app still running, still hosted), then it closes.
        var closedNow = false
        session.windowClosing(second) { closedNow = true }
        let parked = spin(run) { closedNow }
        check("closed: the window that hosts, closing: what it shows parked first (never left where that window's Space was), its app still running and hosted, then it closes",
              before && parked && engine.shown == nil && engine.isHosted(editId) && engine.isHosted(notesId) && w.running(bundleId: "com.apple.TextEdit").count == 1,
              "\(before) \(parked) \(String(describing: engine.shown))")
        secondOpen = false
        session.windowClosed(2)
        check("closed: what the session kept for it gone (nothing hosts now, no card, no item shown, nothing asked for)",
              session.hostingWindow == nil && session.elsewhere[2] == nil && session.shown[2] == nil && session.elsewhere[1] != nil, "\(session.elsewhere) \(session.shown)")
        session.focused(1)
        run {}
        check("closed: the window left, in front: its own item back (its card goes), the items of the one closed still open",
              engine.shown == notesId && session.hostingWindow == 1 && window.elsewhere == nil && session.shown[1] != nil && engine.isHosted(editId), "\(String(describing: engine.shown)) \(session.elsewhere)")
        // Closing a window that doesn't host: closed at once, nothing parked.
        var at = false
        session.windowClosing(second) { at = true }
        check("closed: a window that doesn't host: closed at once, what's shown elsewhere left as it is", at && engine.shown == notesId && session.hostingWindow == 1)
        run { await engine.quitAll() }
        _ = library.perform("activateTab", ["windowId": 1, "tabId": notes])
    }
    do {
        // The window closed before the park got there (its hold over): parked once the session hears it closed.
        let (w, engine, session, window, run) = launch()
        window.isFullScreen = true
        let second = FakeHostedWindow(id: 2, number: 77)
        second.isFullScreen = true
        w.wins[77] = FakeHostWorld.Win(pid: 1, spaces: [FakeHostWorld.marginSpace])
        var secondOpen = true
        session.window = { id in id == nil || id == 1 ? window : id == 2 && secondOpen ? second : nil }
        let editId = HostTarget.app("com.apple.TextEdit").id
        run { session.openApp("com.apple.TextEdit", windowId: 2) }
        let shownThere = engine.shown == editId && session.hostingWindow == 2
        secondOpen = false
        session.windowClosed(2)
        check("closed: the window closed while it still hosted (its hold over): parked then, nothing hosts", spin(run) { engine.shown == nil } && shownThere
              && session.hostingWindow == nil && engine.isHosted(editId), "\(shownThere) \(String(describing: engine.shown))")
        // An app's open into a window that closes while it opens: parked once shown (or given up), never left in its place.
        let third = FakeHostedWindow(id: 3, number: 78)
        third.isFullScreen = true
        w.wins[78] = FakeHostWorld.Win(pid: 1, spaces: [FakeHostWorld.marginSpace])
        var thirdOpen = true
        session.window = { id in id == nil || id == 1 ? window : id == 3 && thirdOpen ? third : nil }
        third.onHosting = { thirdOpen = false; session.windowClosed(3) }
        run { session.openApp("com.apple.Notes", windowId: 3) }
        _ = spin(run) { engine.shown == nil }
        check("closed: an app opening into a window that closed meanwhile: parked (or given up), nothing shown, nothing hosting",
              third.hostings == [true] && engine.shown == nil && session.hostingWindow == nil && session.shown[3] == nil, "\(String(describing: engine.shown)) \(String(describing: session.hostingWindow)) \(session.done.suffix(3))")
        run { await engine.quitAll() }
        _ = library.perform("activateTab", ["windowId": 1, "tabId": notes])
    }
    // ---- a web item's card in the other window: its page's picture, taken as its window leaves ----
    do {
        let links = FakeHostedLinks()
        links.profiles = ["s-default"]
        links.picture = "data:image/jpeg;base64,QUJD"
        let (w, engine, session, window, run) = launch(links: links)
        window.isFullScreen = true
        let second = FakeHostedWindow(id: 2, number: 77)
        second.isFullScreen = true
        w.wins[77] = FakeHostWorld.Win(pid: 1, spaces: [FakeHostWorld.marginSpace])
        session.window = { id in id == nil || id == 1 ? window : id == 2 ? second : nil }
        run { _ = library.perform("newTab", ["windowId": 1, "url": "https://pictured.example/", "title": "Pictured"]) }
        let item = library.items().first { $0.value["url"] as? String == "https://pictured.example/" }?.id ?? ""
        let safariShown = engine.shown == HostTarget.safariWindow("s-default").id && session.shown[1] == item
        run { session.openApp("com.apple.TextEdit", windowId: 2) }
        let asked = links.asked.first { $0.type == "hostPicture" }
        check("elsewhere: a web item's card: its page's picture, asked of its copy for its window and item as it leaves, given to the card",
              safariShown && window.elsewhere == "Pictured" && window.elsewherePicture == links.picture && int(asked?.payload["windowId"]) == session.safariWindows["s-default"]
              && asked?.payload["itemId"] as? String == item && second.elsewherePicture == nil,
              "\(safariShown) \(String(describing: window.elsewhere)) \(String(describing: asked?.payload))")
        session.focused(1)
        run {}
        check("elsewhere: an app's card (the second window's TextEdit): no picture asked (Margin has none of other apps' windows)",
              second.elsewhere != nil && second.elsewherePicture == nil && window.elsewhere == nil && window.elsewherePicture == nil
              && links.asked.filter { $0.type == "hostPicture" }.count == 1, "\(String(describing: second.elsewhere))")
        // A copy slower than `pictureWait`: the card alone, the move not held for it.
        links.pictureDelay = 2
        session.options.pictureWait = 0.05
        let started = Date()
        session.focused(2)
        run {}
        check("elsewhere: a picture not there in time: the card alone, the move not held for it",
              engine.shown == HostTarget.app("com.apple.TextEdit").id && window.elsewhere == "Pictured" && window.elsewherePicture == nil && Date().timeIntervalSince(started) < 1.5,
              "\(String(describing: engine.shown)) \(String(describing: window.elsewhere)) \(Date().timeIntervalSince(started))")
        run { await engine.quitAll() }
        _ = library.perform("activateTab", ["windowId": 1, "tabId": notes])
    }
    do {
        let (_, engine, session, window, run) = launch()
        session.options.preparesBrowser = true
        window.isFullScreen = true
        session.preparationOver()
        session.resumeLast(window)
        run {}
        check("start: the browser ready before the window: no \"Getting you started\", the item at once", window.slowShowings == ["Notes"] && engine.shown == HostTarget.app("com.apple.Notes").id,
              "\(window.slowShowings)")
        run { await engine.quitAll() }
    }
}

// Margin's window in front of what it hosts, the session's side (DECISIONS.md, 2026-11-17): what Margin's window is
// told as an item is shown (not ready until its tab is in front too; a tab switch in the window shown: its item while
// its copy is asked); a placing again that fails never drops the item (shown again once after a pause, behind the
// loader; failing that too, the launcher with the item kept and its window still hosted, out of sight); a field of Margin's letting go of
// the keys gives them back to the app shown; another app's window in Margin's Space told to Margin's window.
func hostedFrontTests() {
    let root = tempFolder("hosted-front")
    defer { try? FileManager.default.removeItem(at: root) }
    let library = Library.open(dataRoot: root, background: false)
    let w = FakeHostWorld()
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    engine.options.privateRetire = 0
    let links = FakeHostedLinks()
    let session = HostedSession(library: library, engine: engine, links: links)
    session.sleep = { _ in await Task.yield() }
    let window = FakeHostedWindow(id: 1, number: FakeHostWorld.marginWindow)
    session.window = { id in id == nil || id == 1 ? window : nil }
    engine.requestSafariWindow = { await session.requestSafariWindow($0) }
    engine.closeSafariWindow = { await session.closeSafariWindow($0, $1) }
    engine.safariFullScreen = { await session.safariFullScreen($0, $1, $2) }
    engine.safariLinked = { await session.safariLinked($0) }
    engine.onEvent = { session.hostEvent($0) }
    engine.loading = { session.loading($0) }
    engine.hostedWindow = { session.hosted($0) }
    engine.others = { session.others($0) }
    links.profiles = ["s-default"]
    var copyWindows: [Int: Int] = [:]
    var ignoredEntries = 0 // asks into full screen its copy answers and Safari doesn't do (mid-change)
    links.onNewWindow = { id, _ in
        guard let pid = w.running(bundleId: "com.apple.Safari").first?.pid else { return }
        let n = w.nextWindow
        w.nextWindow += 1
        w.wins[n] = FakeHostWorld.Win(pid: pid, spaces: [FakeHostWorld.desktop])
        w.apps[pid]?.windows.append(n)
        copyWindows[id] = n
    }
    links.onSetWindowState = { id, on in
        guard let n = copyWindows[id], let pid = w.wins[n]?.pid else { return }
        if on, ignoredEntries > 0 { ignoredEntries -= 1; return }
        w.applyFullScreen(pid: pid, window: n, on)
    }
    links.onCloseWindow = { id in if let n = copyWindows.removeValue(forKey: id) { w.closeWindow(n) } }
    func run(_ body: @escaping () async -> Void = {}) { hostRun { await body(); await session.idle() } }
    func page(_ left: CGFloat) -> CGRect { CGRect(x: left, y: 41, width: 1512 - 8 - left, height: 933) }
    _ = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])

    // ---- a web item: not ready until its tab is in front in its window too ----
    run { _ = library.perform("newTab", ["windowId": 1, "url": "https://example.com/", "title": "Example"]) }
    let safari = HostTarget.safariWindow("s-default").id
    let item = library.items().first { $0.value["url"] as? String == "https://example.com/" }?.id ?? ""
    let mine = copyWindows.values.first ?? 0
    guard engine.shown == safari, !item.isEmpty, w.bounds(window: mine) == page(260) else { return check("front: a web item shown in its Safari window", false, "\(session.done.suffix(6))") }
    check("front: a web item's first show: Margin's window told it's being shown, with its title, until its tab is in front too; then nothing pending", window.showings == ["Example", nil] && window.hosted == mine
          && window.loading == nil, "\(window.showings)")
    check("front: … the loader's icon Safari's", window.showingApps.suffix(2) == ["com.apple.Safari", nil], "\(window.showingApps)")
    let showings = window.showings.count, slowShowings = window.slowShowings.count
    run { _ = library.perform("newTab", ["windowId": 1, "url": "https://second.example/", "title": "Second"]) }
    // (docs/LINK-RESILIENCE.md §1 rule 8, 2026-11-24: until then nothing was said for a tab switch, and one its copy was
    // slow to make showed nothing of the pick.)
    check("front: a second web item of the profile (a tab switch in the window shown): Margin's window told it while its copy is asked, not as slow (the page's grace keeps a quick one unseen), then nothing pending",
          Array(window.showings.dropFirst(showings)) == ["Second", nil] && window.slowShowings.count == slowShowings && window.showing == nil && engine.shown == safari,
          "\(window.showings.dropFirst(showings))")
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": item]) }

    // ---- from an app back to the web item: its tab in front while its window is still parked, then the window in ----
    run { session.openApp("com.apple.TextEdit", windowId: 1) }
    var parkedAtTab: Bool?
    links.onHostShow = { parkedAtTab = w.wins[mine]?.priv != nil && w.spaces(window: mine) == [] }
    let showingsMark = window.showings.count
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": item]) }
    links.onHostShow = nil
    check("front: a web item whose Safari window is there already (parked): its tab asked of the copy while the window is still out of sight, then the window comes in (the right page from the first frame); told as being shown meanwhile",
          parkedAtTab == true && engine.shown == safari && w.inMargin == [mine] && Array(window.showings.dropFirst(showingsMark)) == ["Example", nil] && session.shown[1] == item,
          "parked at its tab \(String(describing: parkedAtTab)) \(window.showings.dropFirst(showingsMark))")

    // ---- a field of Margin's lets go of the keys: the app shown has them again; another window in Margin's Space ----
    let safariPid = w.wins[mine]?.pid ?? 0
    let activations = w.calls.filter { $0 == "activate \(safariPid) \(mine)" }.count
    session.fieldClosed(window)
    run()
    _ = hostRun { await Task.yield(); return true }
    check("front: a field of Margin's (the palette) closed with a host shown: that app activated again", w.calls.filter { $0 == "activate \(safariPid) \(mine)" }.count == activations + 1, "\(w.calls.suffix(3))")
    session.others(777)
    session.others(nil)
    check("front: another app's window in Margin's Space: Margin's window told to let it in front, and when it's gone", window.yields == [.some(777), nil], "\(window.yields)")
    let read = HostEngine.FrontRead(hosted: mine, marginLayer: 1, marginAbove: false)
    session.front(read)
    check("front: the poll's read at rest of Margin's window and the one shown: passed to the Margin window hosting", window.frontReads == [read], "\(window.frontReads)")

    // ---- a placing whose entry into full screen isn't done (twice): the item kept, shown again after a pause ----
    var closes = links.types().filter { $0 == "closeWindow" || $0 == "hostClose" }.count
    var mark = window.showings.count
    ignoredEntries = 2 // (its ask, and the one asked once more)
    window.layout.left = 320
    session.pageRectChanged(window)
    run()
    check("front: a placing that left Safari's window out of full screen (two asks not done): never closed or dropped: shown again once after a pause, at the new page area, its item still the one shown",
          engine.shown == safari && w.bounds(window: mine) == page(320) && w.wins[mine]?.fullScreen == true && w.inMargin == [mine] && session.shown[1] == item && session.open[item] != nil
          && links.types().filter { $0 == "closeWindow" || $0 == "hostClose" }.count == closes && window.hosting && window.hosted == mine
          && session.done.contains { $0.contains("(not fitted)") } && session.done.contains { $0.contains("shown again after its placing failed") }, "\(session.done.suffix(5))")
    check("front: … the loader's name kept up between the two tries (Margin's window told it's still being shown), cleared once it is", Array(window.showings.dropFirst(mark)) == ["Safari", nil], "\(window.showings.dropFirst(mark))")

    // ---- neither try works: the launcher, the item kept and its window still hosted (out of sight); a click shows it ----
    closes = links.types().filter { $0 == "closeWindow" || $0 == "hostClose" }.count
    mark = window.showings.count
    ignoredEntries = 99
    window.layout.left = 300
    session.pageRectChanged(window)
    run()
    check("front: a placing that fails, and again after the pause: nothing shown (the launcher), but nothing torn down: the item kept open, its Safari window still hosted and never asked to close",
          engine.shown == nil && !window.hosting && window.hosted == nil && session.open[item] != nil && library.items().contains { $0.id == item } && engine.isHosted(safari)
          && w.wins[mine] != nil && links.types().filter { $0 == "closeWindow" || $0 == "hostClose" }.count == closes && window.showing == nil
          && session.done.contains { $0.contains("hosted still, out of sight") }, "\(session.done.suffix(5))")
    ignoredEntries = 0
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": item]) }
    check("front: … and its row clicked once Safari can: shown again, in full screen at the page area", engine.shown == safari && w.bounds(window: mine) == page(300) && w.wins[mine]?.fullScreen == true && w.inMargin == [mine]
          && session.shown[1] == item && window.hosting, "\(session.done.suffix(4))")
}

// The sidebar's edge dragged while hosting (HostedSession.sidebarResizing): the real engine on the stand-in window
// manager, a stand-in Margin window whose layout the test moves as the page would while its handle is dragged. The
// page area's changes are held for the whole drag (Margin's window is in front: the sidebar slides over the hosted
// window as it is); let go, the one shown is placed once, behind the loader, at the page area the drag ended on, from that placement alone (nothing reserved twice, nothing on Margin's own
// Space); a parked one keeps what it had until it's next shown, and is placed once then.
// Live resize (docs/HOSTING-CORE.md "Live resize: tiles in Margin's Space"): the same drag with the stand-in world's
// tiles on: the one shown follows each page area of the drag (nothing held, no loader), the parked one sized once it's
// over, nothing out of or into full screen.
func liveSidebarResizeTests() {
    let root = tempFolder("hosted-live-resize")
    defer { try? FileManager.default.removeItem(at: root) }
    let library = Library.open(dataRoot: root, background: false)
    let w = FakeHostWorld()
    w.tilesOn = true
    w.minSize["com.apple.Notes"] = CGSize(width: 1100, height: 500) // (its tile says so: the page area's floor while it's shown)
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    engine.options.privateRetire = 0
    let session = HostedSession(library: library, engine: engine, links: FakeHostedLinks())
    session.sleep = { _ in await Task.yield() }
    let window = FakeHostedWindow(id: 1, number: FakeHostWorld.marginWindow)
    session.window = { id in id == nil || id == 1 ? window : nil }
    engine.onEvent = { session.hostEvent($0) }
    engine.loading = { session.loading($0) }
    engine.hostedWindow = { session.hosted($0) }
    engine.onMinimum = { session.minimum($0) } // (as ShellHostedGlue wires it)
    func run(_ body: @escaping () async -> Void = {}) { hostRun { await body(); await session.idle() } }
    _ = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])
    func windowOf(_ bundle: String) -> Int { w.running(bundleId: bundle).first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }
    func count(_ prefix: String, since: Int = 0) -> Int { w.calls.dropFirst(since).filter { $0.hasPrefix(prefix) }.count }
    func page(_ left: CGFloat) -> CGRect { CGRect(x: left, y: 41, width: 1512 - 8 - left, height: 933) }
    run { session.openApp("com.apple.TextEdit", windowId: 1) }
    check("live resize (session): an app with no minimum shown: none told to Margin's window", window.minimums.last == .some(nil) || window.minimums.isEmpty, "\(window.minimums)")
    run { session.openApp("com.apple.Notes", windowId: 1) }
    check("live resize (session): an app with its own minimum shown: its width told to Margin's window (its page's drag stops there)", window.minimums.last == .some(1100), "\(window.minimums)")
    let edit = windowOf("com.apple.TextEdit"), notes = windowOf("com.apple.Notes")
    guard engine.shown == HostTarget.app("com.apple.Notes").id, w.tileOf(notes) != nil, w.tileOf(edit) != nil, w.bounds(window: notes) == page(260) else {
        return check("live resize (session): two apps hosted in tiles of Margin's Space", false, "\(session.done.suffix(6)) \(w.calls.suffix(10))")
    }
    let mark = w.calls.count, loadings = window.loadings.count
    session.sidebarResizing(window, true)
    var followed = true
    for left in [270.0, 285, 300, 322, 340] {
        window.layout.left = left
        session.pageRectChanged(window)
        run { await w.sleep(0.01) }
        if w.bounds(window: notes) != page(CGFloat(left)) { followed = false }
    }
    check("live resize (session): the one shown follows each page area of the drag (its tile's rect), the hole the page area meanwhile, nothing held",
          followed && session.following && window.followingPage && session.resizing == 1 && count("fullScreen", since: mark) == 0 && count("tileRect \(w.tileOf(edit) ?? 0)", since: mark) == 0,
          "\(w.calls.dropFirst(mark))")
    session.sidebarResizing(window, false)
    run()
    for _ in 0..<4 { _ = hostRun { await engine.pageRectChanged(HostPlacement(page: page(340), area: FakeHostWorld.display)) } }
    check("live resize (session): let go: Margin's page area the drag's last, the parked one sized out of sight after it, no loader, nothing in or out of full screen, the hole the window's again",
          engine.pageRect == page(340) && w.bounds(window: notes) == page(340) && w.bounds(window: edit) == page(340) && w.spaces(window: edit) == [] && window.loadings.count == loadings
          && count("fullScreen", since: mark) == 0 && !session.following && !window.followingPage && window.hosted == notes && w.listsMarginOnly, "\(w.calls.dropFirst(mark)) \(window.loadings.dropFirst(loadings))")
}

func sidebarResizeTests() {
    let root = tempFolder("hosted-resize")
    defer { try? FileManager.default.removeItem(at: root) }
    let library = Library.open(dataRoot: root, background: false)
    let w = FakeHostWorld()
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    engine.options.privateRetire = 0
    let session = HostedSession(library: library, engine: engine, links: FakeHostedLinks())
    session.sleep = { _ in await Task.yield() }
    let window = FakeHostedWindow(id: 1, number: FakeHostWorld.marginWindow)
    session.window = { id in id == nil || id == 1 ? window : nil }
    engine.onEvent = { session.hostEvent($0) }
    engine.loading = { session.loading($0) }
    engine.hostedWindow = { session.hosted($0) }
    func run(_ body: @escaping () async -> Void = {}) { hostRun { await body(); await session.idle() } }
    _ = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])
    func windowOf(_ bundle: String) -> Int { w.running(bundleId: bundle).first.flatMap { w.apps[$0.pid]?.windows.first } ?? 0 }
    func item(_ bundle: String) -> String { library.items().first { $0.value["url"] as? String == "app://" + bundle }?.id ?? "" }
    func count(_ prefix: String, since: Int = 0) -> Int { w.calls.dropFirst(since).filter { $0.hasPrefix(prefix) }.count }
    // The page area for a sidebar edge at `left`, as Margin's layout gives it (Arcadia's: 8 pt from the other edges).
    func page(_ left: CGFloat) -> CGRect { CGRect(x: left, y: 41, width: 1512 - 8 - left, height: 933) }
    func drag(to lefts: [Double]) { for left in lefts { window.layout.left = left; session.pageRectChanged(window); run() } }

    // Two full-screen apps: Notes shown, TextEdit parked, both placed for the page area beside a 260 pt sidebar.
    run { session.openApp("com.apple.TextEdit", windowId: 1) }
    run { session.openApp("com.apple.Notes", windowId: 1) }
    let edit = windowOf("com.apple.TextEdit"), notes = windowOf("com.apple.Notes")
    let editId = HostTarget.app("com.apple.TextEdit").id, notesId = HostTarget.app("com.apple.Notes").id
    guard engine.shown == notesId, engine.hosts[editId]?.phase == .parked, w.bounds(window: notes) == page(260) else {
        return check("resize: two full-screen apps hosted, one shown and one parked", false, "\(session.done.suffix(6))")
    }

    // ---- a drag: nothing placed while it lasts ----
    var mark = w.calls.count
    var reserves = w.reserves.count
    session.sidebarResizing(window, true)
    drag(to: [270, 285, 300, 322, 340])
    check("resize: while the edge is dragged the page area's changes are held: nothing leaves or enters full screen, nothing is moved or reserved, the engine's page area as it was",
          count("fullScreen", since: mark) == 0 && count("move", since: mark) == 0 && w.reserves.count == reserves && engine.pageRect == page(260) && w.bounds(window: notes) == page(260)
          && session.resizing == 1 && !session.done.contains { $0.hasPrefix("page area changed") }, "\(w.calls.dropFirst(mark))")
    check("resize: the hosted window stays the one shown through the drag (nothing lifted or told again: Margin's window is in front of it anyway)",
          window.hosted == notes && window.loading == nil && window.showing == nil, "\(window.hosteds)")

    // ---- let go: placed once, at the page area the drag ended on ----
    let loadingsAtDrag = window.loadings.count
    session.sidebarResizing(window, false)
    run()
    check("resize: let go over a full-screen member: placed behind the loader (loading said once, then over), its bounds read again after",
          Array(window.loadings.dropFirst(loadingsAtDrag)).count == 2 && window.loadings.last == .some(nil) && window.moves >= 1, "\(window.loadings.dropFirst(loadingsAtDrag)) \(window.moves)")
    let sent = w.reserves.dropFirst(reserves)
    check("resize: let go: the shown window placed once (one exit from full screen, one entry), at the new page area, still a member of Margin's Space",
          count("fullScreen false \(notes)", since: mark) == 1 && count("fullScreen true \(notes)", since: mark) == 1 && w.bounds(window: notes) == page(340)
          && w.spaces(window: notes) == [FakeHostWorld.marginSpace] && w.wins[notes]?.fullScreen == true && engine.shown == notesId && engine.pageRect == page(340)
          && session.done.filter { $0.hasPrefix("page area changed") }.count == 1, "\(w.calls.dropFirst(mark)) \(String(describing: w.bounds(window: notes)))")
    check("resize: its reservation is the new page area's alone (260 → 340: never the two added up), on its own Space, none on Margin's; Mission Control Margin's Space only",
          !sent.isEmpty && sent.allSatisfy { $0.edges == SlotEdges(left: 340, right: 8, top: 8, bottom: 8) && $0.space != FakeHostWorld.marginSpace }
          && (w.reservation[FakeHostWorld.marginSpace] ?? .zero).isZero && w.listsMarginOnly, "\(sent.map { "\($0.space): \($0.edges.text)" })")
    check("resize: then the hosted window shown again in Margin's window, nothing held", window.hosted == notes && session.resizing == nil, "\(window.hosteds)")
    check("resize: the parked one untouched: still full screen, out of sight, placed for the page area it had", count("fullScreen false \(edit)", since: mark) == 0 && count("fullScreen true \(edit)", since: mark) == 0
          && w.wins[edit]?.fullScreen == true && w.spaces(window: edit) == [] && engine.hosts[editId]?.placedPage == page(260), "\(String(describing: engine.hosts[editId]?.placedPage))")

    // ---- the parked one, shown next: placed once then, with the loading bar, never shown at its old place ----
    mark = w.calls.count
    reserves = w.reserves.count
    let loadings = window.loadings.count
    var seenAtOldPlace = false
    let before = engine.hostedWindow
    engine.hostedWindow = { number in if number == edit, w.bounds(window: edit) != page(340) { seenAtOldPlace = true }; before?(number) }
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": item("com.apple.TextEdit")]) }
    engine.hostedWindow = before
    check("resize: the parked one shown next: placed for the new page area as it's shown (one exit, one entry), the loading bar meanwhile, never in Margin's Space at its old place",
          engine.shown == editId && count("fullScreen false \(edit)", since: mark) == 1 && count("fullScreen true \(edit)", since: mark) == 1 && w.bounds(window: edit) == page(340)
          && !seenAtOldPlace && Array(window.loadings.dropFirst(loadings)).count == 2 && window.loadings.last == .some(nil)
          && w.reserves.dropFirst(reserves).allSatisfy { $0.edges == SlotEdges(left: 340, right: 8, top: 8, bottom: 8) }, "\(w.calls.dropFirst(mark)) \(window.loadings.dropFirst(loadings))")
    mark = w.calls.count
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": item("com.apple.Notes")]) }
    check("resize: back to the one placed by the drag: a switch, nothing placed again", engine.shown == notesId && count("fullScreen", since: mark) == 0 && w.bounds(window: notes) == page(340), "\(w.calls.dropFirst(mark))")

    // ---- a change asked just before the drag, its turn come during it: held too; a drag back to where it began: nothing placed ----
    mark = w.calls.count
    window.layout.left = 300
    session.pageRectChanged(window) // (queued, not yet run)
    session.sidebarResizing(window, true)
    run()
    drag(to: [280, 310, 340])
    check("resize: a change queued before the drag began isn't placed during it", count("fullScreen", since: mark) == 0 && engine.pageRect == page(340), "\(w.calls.dropFirst(mark))")
    session.sidebarResizing(window, false)
    run()
    check("resize: let go where it began: nothing leaves full screen", count("fullScreen", since: mark) == 0 && w.bounds(window: notes) == page(340) && window.hosted == notes, "\(w.calls.dropFirst(mark))")

    // ---- a window-mode app (one that can't go full screen): it follows the drag live, by Accessibility (one frame set in
    // flight at a time, the newest page area wins), and is checked once at the page area the drag ended on ----
    run { session.openApp("com.apple.FaceTime", windowId: 1) }
    let ft = windowOf("com.apple.FaceTime"), ftId = HostTarget.app("com.apple.FaceTime").id
    check("resize: FaceTime in window mode at the page area", engine.shown == ftId && engine.mode(of: ftId) == .window && w.bounds(window: ft) == page(340), "\(session.done.suffix(4))")
    mark = w.calls.count
    session.sidebarResizing(window, true)
    // (Each step a display frame of the stand-in clock, as live-resize-tests' drags: the live pump is a Task of its own
    // beside the session, sending a frame and reading it land on its own sleeps, which `run()` (the session idle) never
    // waits for, so how far it had got by then was the machine's: on GitHub's virtual Macs the frame at 330 alone, both
    // runs, 2026-12-03.)
    for left in [330.0, 300, 280, 250] { window.layout.left = left; session.pageRectChanged(window); run(); run { await w.sleep(0.009) } }
    let liveFrames = count("frame \(ft)", since: mark)
    check("resize (window mode): it follows the drag live by Accessibility: its frame set as the page area moves (at most once a change), at the drag's last page area, the hole its bounds (read again as it moves), never the page area around it",
          liveFrames >= 1 && liveFrames <= 4 && w.bounds(window: ft) == page(250) && session.following && !window.followingPage, "\(w.calls.dropFirst(mark))")
    let movesBefore = window.moves, loadingsBefore = window.loadings.count
    session.sidebarResizing(window, false)
    run()
    check("resize (window mode): let go: checked at the new page area (already there: nothing set again), never parked or put in full screen for it, no loader (it stays in sight); its bounds read again",
          count("frame \(ft)", since: mark) == liveFrames && w.bounds(window: ft) == page(250) && count("move \(ft)", since: mark) == 0 && count("fullScreen", since: mark) == 0
          && window.hosted == ft && window.loadings.count == loadingsBefore && window.moves == movesBefore + 1 && !session.following && !window.followingPage, "\(w.calls.dropFirst(mark)) \(window.loadings.dropFirst(loadingsBefore))")
    check("resize: both parked full-screen members still as they were (placed again only when shown)", engine.hosts[notesId]?.placedPage == page(340) && engine.hosts[editId]?.placedPage == page(340)
          && w.wins[notes]?.fullScreen == true && w.wins[edit]?.fullScreen == true)

    // ---- Margin's window taken out of full screen mid-drag: the drag is over for hosting, nothing shown or held ----
    session.sidebarResizing(window, true)
    session.leavingFullScreen(window)
    window.isFullScreen = false
    session.leftFullScreen(window)
    run()
    check("resize: Margin's window out of full screen mid-drag: nothing shown in it, not hosting", window.hosted == nil && !window.hosting, "\(window.hosteds)")
    window.isFullScreen = true
    session.sidebarResizing(window, false)
    run()
    check("resize: … and the drag over: nothing held", session.resizing == nil)

    // ---- an app that comes to be shown mid-drag (picked just before the drag): placed once when the drag ends ----
    window.layout.left = 250
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": item("com.apple.Notes")]) } // (placed for the page area as it is: 250)
    mark = w.calls.count
    session.sidebarResizing(window, true)
    drag(to: [270, 290])
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": item("com.apple.FaceTime")]) }
    drag(to: [300, 310])
    check("resize: an app shown mid-drag: Margin's window told its window, its frame held from then on", engine.shown == ftId && window.hosted == ft && w.bounds(window: ft) == page(290)
          && count("frame \(ft)", since: mark) <= 1, "\(window.hosteds) \(w.calls.dropFirst(mark))")
    session.sidebarResizing(window, false)
    run()
    check("resize: … placed once more when the drag ends, at the page area it ended on", w.bounds(window: ft) == page(310) && session.resizing == nil,
          "\(String(describing: w.bounds(window: ft)))")

    // ---- nothing shown: a drag is the page's alone ----
    run { await engine.quitAll() }
    run()
    let callsBefore = w.calls.count
    session.sidebarResizing(window, true)
    session.sidebarResizing(window, false)
    run()
    check("resize: nothing hosted: nothing placed, nothing held after", w.calls.count == callsBefore && session.resizing == nil, "\(w.calls.dropFirst(callsBefore))")
}

// The page area while hosting: Margin's own layout at its whole width (the theme's frame around it).
func hostedGeometryTests() {
    let arcadia = PageLayout(left: 260, top: 8, right: 8, bottom: 8, radius: 6, radii: [6, 6, 6, 6], width: 1512, height: 949, mode: "fullscreen")
    let display = CGRect(x: 0, y: 33, width: 1512, height: 949)
    check("hosted: the page area: Margin's whole window less the theme's insets", MarginWindowGeometry.pageRect(layout: arcadia, content: display) == CGRect(x: 260, y: 41, width: 1244, height: 933))
    check("hosted: a layout measured at another size: no page area until the page measures again", MarginWindowGeometry.pageRect(layout: arcadia, content: CGRect(x: 0, y: 33, width: 1200, height: 800)) == nil)
    check("hosted: that page area as its own Space's reservation", HostLayout.plan(HostPlacement(page: CGRect(x: 260, y: 41, width: 1244, height: 933), area: display)) == SlotEdges(left: 260, right: 8, top: 8, bottom: 8))
    check("hosted: a search's address: the engine's, else Google's", LibraryWindowSource.searchUrl("a b&c", template: nil).hasPrefix("https://www.google.com/search?client=safari")
          && LibraryWindowSource.searchUrl("a b&c", template: nil).contains("q=a%20b%26c")
          && LibraryWindowSource.searchUrl("x", template: "https://duckduckgo.com/?q=%s&t=osx&ia=web") == "https://duckduckgo.com/?q=x&t=osx&ia=web"
          && LibraryWindowSource.searchUrl("x", template: "javascript:%s").hasPrefix("https://www.google.com/"))
}

// The shell: the library is the windows' source, the first run's space, the engine wired to the session.
func hostedShellTests() {
    let root = tempFolder("hosted-shell")
    defer { try? FileManager.default.removeItem(at: root) }
    var options = Shell.Options()
    options.harness = true
    options.root = URL(fileURLWithPath: "../../dist/app")
    options.dataRoot = root
    let w = FakeHostWorld()
    options.hostSystem = w
    let shell = Shell(link: SocketLink(), apps: StubApps(), hotKeys: FakeRegistrar(), options: options)
    defer { shell.stop {} }
    check("hosted shell: the host engine made on the harness's system", shell.host != nil)
    let source = shell.makeHostedSource()
    check("hosted shell: Margin's windows draw the library, the session its requests' sink", source is LibraryWindowSource && shell.hosted != nil && shell.library.onRequests != nil)
    check("hosted shell: the first run with nothing to import: one space made, for the person to name in the editor",
          shell.library.spaces().count == 1 && shell.library.spaces().first?.value["name"] as? String == "Personal"
            && shell.hosted?.done.contains { $0.contains("a first space made, for the person to name") } == true)
    check("hosted shell: the engine's Safari windows are the copies'", shell.host?.requestSafariWindow != nil && shell.host?.closeSafariWindow != nil && shell.host?.safariFullScreen != nil && shell.host?.safariLinked != nil && shell.host?.loading != nil)
    check("hosted shell: Margin's window told the hosted window, and another app's window in its Space", shell.host?.hostedWindow != nil && shell.host?.others != nil)
    check("hosted shell: a palette pick goes to the session", shell.openApp != nil)
    shell.track()
    check("hosted shell: a read polls the host, nothing to come back for with nothing hosted or linked", shell.pollTimer == nil)
    // An app hosted with no browser's copy linked: the engine's own events start the shell's reads, which then go on
    // while it's hosted (the real screen, 2026-11-17: nothing had started them, the poll never ran).
    if let engine = shell.host {
        hostRun { _ = await engine.open(app: .app("com.apple.TextEdit"), in: HostPlacement(page: CGRect(x: 260, y: 8, width: 1000, height: 700), area: FakeHostWorld.display), marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace) }
        hostRun { await w.sleep(0.05) }
        let before = engine.polls
        check("hosted shell: an app hosted and no copy linked: the shell's reads started by the engine's events, armed again while it's hosted", engine.hasHosts && shell.pollTimer != nil, "hosts \(engine.hasHosts) timer \(shell.pollTimer != nil)")
        shell.track()
        check("hosted shell: and each read polls the host", engine.polls > before && shell.pollTimer != nil, "\(before) → \(engine.polls)")
    }
}


// Margin in front, for the keys' gate (the shell's other parts: none).
final class OwnFrontApps: AppWatch {
    var frontPid: pid_t? { ProcessInfo.processInfo.processIdentifier }
    func pids(of bundleId: String) -> Set<pid_t> { [] }
    var onChange: ((String) -> Void)?
    func start() {}
    func stop() {}
}

// The keys Margin holds come from its own settings, the ones its Settings page edits (2026-12-01: they came from the
// linked Safari copy's own `keys`, so a key changed in Margin's Settings was kept and shown but never held): a change
// there is held at once, the old combination let go, an app key turned off let go, Reset back to the defaults.
func hostedKeysFromSettingsTests() {
    let root = tempFolder("hosted-keys-settings")
    defer { try? FileManager.default.removeItem(at: root) }
    var options = Shell.Options()
    options.harness = true
    options.root = URL(fileURLWithPath: "../../dist/app")
    options.dataRoot = root
    let fake = FakeRegistrar()
    let shell = Shell(link: SocketLink(), apps: OwnFrontApps(), hotKeys: fake, options: options)
    defer { shell.stop {} }
    let source = shell.makeHostedSource()
    let held = { Set(fake.held.values) }
    let combo = { (t: String) in Combo.parse(t)! }
    check("keys from settings: nothing changed in Margin's Settings: the defaults", shell.hostedKeyBindings == ShortcutSet.bindings)
    shell.rebindHostedKeys()
    shell.shortcuts.set(active: true)
    check("keys from settings: held, ⌥⌘↓ next tab, ⌘D the pin", held().contains(combo("Alt+Meta+ArrowDown")) && held().contains(combo("Meta+KeyD")), "\(held())")
    let before = fake.held.count

    // A shortcut changed in Settings (its patch as settings-form.ts saveField makes it), through the UI's request.
    _ = source.perform("updateSettings", ["patch": ["shortcuts": ["nextTab": "Ctrl+Alt+KeyN", "prevTab": "Alt+Meta+ArrowUp", "nextSpace": "Alt+Meta+ArrowRight", "prevSpace": "Alt+Meta+ArrowLeft"]]])
    check("keys from settings: a key changed in Settings held at once, live (no restart, no new hold)",
          held().contains(combo("Ctrl+Alt+KeyN")) && shell.shortcuts.isActive, "\(held())")
    check("keys from settings: its old combination let go", !held().contains(combo("Alt+Meta+ArrowDown")) && fake.held.count == before, "\(held())")
    let nextTab = fake.held.first { $0.value == combo("Ctrl+Alt+KeyN") }?.key
    var ran: [AppCommand] = []
    let was = shell.shortcuts.onCommand
    shell.shortcuts.onCommand = { command, _ in ran.append(command) }
    if let nextTab { fake.onHit?(nextTab) }
    shell.shortcuts.onCommand = was
    check("keys from settings: the new one runs next tab", ran == [.nextTab], "\(ran)")

    // An app key turned off ('' in `appKeys`), then the sidebar's key changed.
    _ = source.perform("updateSettings", ["patch": ["appKeys": ["togglePin": ""]]])
    check("keys from settings: an app key turned off: let go (⌘D the app in front's again)", !held().contains(combo("Meta+KeyD")) && fake.held.count == before - 1, "\(held())")
    _ = source.perform("updateSettings", ["patch": ["sidebarShortcut": "Alt+KeyK"]])
    check("keys from settings: the sidebar's key changed: held, ⌥S let go", held().contains(combo("Alt+KeyK")) && !held().contains(combo("Alt+KeyS")))

    // A rebind for what's in front (the shell's reads): Margin's settings' keys still.
    shell.rebindHostedKeys()
    check("keys from settings: a rebind for what's in front keeps Margin's settings' keys", held().contains(combo("Ctrl+Alt+KeyN")) && held().contains(combo("Alt+KeyK")))

    // Reset shortcuts (the core's defaults written back: settings-form.ts resetShortcuts).
    _ = source.perform("updateSettings", ["patch": ["sidebarShortcut": "Alt+KeyS",
        "shortcuts": ["nextTab": "Alt+Meta+ArrowDown", "prevTab": "Alt+Meta+ArrowUp", "nextSpace": "Alt+Meta+ArrowRight", "prevSpace": "Alt+Meta+ArrowLeft"],
        "appKeys": ["focusAddress": "Meta+KeyL", "copyUrl": "Shift+Meta+KeyC", "togglePin": "Meta+KeyD", "reopenArchived": "Shift+Meta+KeyT", "littleArc": "Alt+Meta+KeyN",
                    "addSplit": "Ctrl+Shift+Equal", "spaceDigits": "Ctrl+Digit1", "itemDigits": "Meta+Digit1", "paneFocus": "Ctrl+Alt+ArrowLeft", "paneMove": "Ctrl+Alt+Shift+ArrowLeft"]]])
    check("keys from settings: Reset: the defaults held again, the changed ones let go",
          shell.hostedKeyBindings == ShortcutSet.bindings && held() == Set(ShortcutSet.bindings.keys) && !held().contains(combo("Ctrl+Alt+KeyN")), "\(held())")

    // Let go (another app in front): a change is kept for the next hold, nothing registered meanwhile.
    shell.shortcuts.set(active: false)
    let registrations = fake.registrations
    _ = source.perform("updateSettings", ["patch": ["appKeys": ["addSplit": "Ctrl+Alt+KeyP"]]])
    check("keys from settings: changed while let go: nothing registered", fake.held.isEmpty && fake.registrations == registrations)
    shell.shortcuts.set(active: true)
    check("keys from settings: and held as changed at the next hold", held().contains(combo("Ctrl+Alt+KeyP")) && !held().contains(combo("Ctrl+Shift+Equal")))
    shell.shortcuts.set(active: false)
}

// Another item picked while an app's first open waits for its window (Tirth, 2026-11-20): that one starts at once, the
// first one's open given up (an app it started asked to quit, not waited for: no memory held for an app passed over; its
// loading bar gone), Margin's window hosting all along (no launcher between them). Picked by the tab keys, an app not
// running yet is held a moment first: one only passed over is never started.
func hostedSupersedeTests() {
    let root = tempFolder("hosted-supersede")
    defer { try? FileManager.default.removeItem(at: root) }
    let library = Library.open(dataRoot: root, background: false)
    let w = FakeHostWorld()
    let engine = HostEngine(system: w, marker: nil, pid: 1)
    engine.options.privateRetire = 0
    let links = FakeHostedLinks()
    let session = HostedSession(library: library, engine: engine, links: links)
    session.sleep = { _ in await Task.yield() }
    session.appName = { ["com.apple.Notes": "Notes", "com.apple.TextEdit": "TextEdit", "com.apple.FaceTime": "FaceTime", "com.apple.calculator": "Calculator"][$0] }
    session.options.preparesBrowser = false
    let window = FakeHostedWindow(id: 1, number: FakeHostWorld.marginWindow)
    session.window = { id in id == nil || id == 1 ? window : nil }
    engine.onEvent = { session.hostEvent($0) }
    engine.loading = { session.loading($0) }
    engine.hostedWindow = { session.hosted($0) }
    func run(_ body: @escaping () async -> Void = {}) { hostRun { await body(); await session.idle() } }
    let launches = { (bundle: String) in w.calls.filter { $0 == "launch \(bundle)" }.count }
    _ = library.perform("createSpace", ["windowId": 1, "name": "Home", "emoji": "🏠"])

    // Notes starts with no window and makes none: its open waits; at its reopen (1.5 s in), TextEdit is clicked.
    w.launchWindows = 0
    var notesPid: pid_t?
    var picked = 0
    w.onReopen = { pid in
        guard w.apps[pid]?.bundle == "com.apple.Notes", picked == 0 else { return nil }
        picked += 1
        notesPid = pid
        w.launchWindows = 1
        session.openApp("com.apple.TextEdit", windowId: 1)
        return nil
    }
    let start = w.clock
    run { session.openApp("com.apple.Notes", windowId: 1) }
    w.onReopen = nil
    let notesItem = library.items().first { $0.value["url"] as? String == "app://com.apple.Notes" }?.id ?? ""
    let editItem = library.items().first { $0.value["url"] as? String == "app://com.apple.TextEdit" }?.id ?? ""
    let edit = HostTarget.app("com.apple.TextEdit").id, notes = HostTarget.app("com.apple.Notes").id
    check("supersede: TextEdit picked while Notes' first open waited for its window: TextEdit shown, Notes' open given up (nothing hosted for it)",
          picked == 1 && engine.shown == edit && session.shown[1] == editItem && !engine.isHosted(notes) && session.done.contains { $0.contains("its open given up") },
          "\(String(describing: engine.shown)) \(session.done.suffix(4))")
    check("supersede: …at once, not after Notes' whole wait for a window (12 s)", w.clock - start < 6, "\(w.clock - start) s")
    check("supersede: …Notes, started for that open, asked to quit (no memory held for an app passed over), no longer Margin's to keep",
          notesPid.map { w.calls.contains("terminate \($0)") } == true && engine.launchedPid(bundleId: "com.apple.Notes") == nil, "\(w.calls.suffix(6))")
    check("supersede: …Margin's window hosting all along (no launcher between them), the loader gone, no loading bar left on Notes' row",
          window.hostings == [true] && window.showing == nil && window.loadingTabs.isEmpty && !notesItem.isEmpty,
          "\(window.hostings) \(String(describing: window.showing)) \(window.loadingTabs)")
    // Notes picked again: started anew (its last instance's exit waited for, never hosted), shown.
    let before = launches("com.apple.Notes")
    run { _ = library.perform("activateTab", ["windowId": 1, "tabId": notesItem]) }
    check("supersede: Notes picked again: started anew and shown", engine.shown == notes && session.shown[1] == notesItem && launches("com.apple.Notes") == before + 1,
          "\(String(describing: engine.shown)) \(session.done.suffix(3))")

    // ---- the tab keys: FaceTime passed over (never started), Calculator, where they stop, started ----
    let faceItem = (library.perform("addItem", ["windowId": 1, "target": ItemTarget.app(bundleId: "com.apple.FaceTime", name: "FaceTime").json]).result as? JSONObject)?["tabId"] as? String ?? ""
    let calcItem = (library.perform("addItem", ["windowId": 1, "target": ItemTarget.app(bundleId: "com.apple.calculator", name: "Calculator").json]).result as? JSONObject)?["tabId"] as? String ?? ""
    var next: String? = calcItem
    session.sleep = { _ in
        // (The next press comes while FaceTime is held: the keys move on to Calculator.)
        if let item = next, session.requested[1] == faceItem { next = nil; session.cycled(windowId: 1); _ = library.perform("activateTab", ["windowId": 1, "tabId": item]) }
        await Task.yield()
    }
    let faceLaunches = launches("com.apple.FaceTime")
    run { session.cycled(windowId: 1); _ = library.perform("activateTab", ["windowId": 1, "tabId": faceItem]) }
    check("supersede: the tab keys passing over FaceTime (not running): never started, nothing on its row; Calculator, where they stopped, started and shown",
          next == nil && launches("com.apple.FaceTime") == faceLaunches && engine.shown == HostTarget.app("com.apple.calculator").id && session.shown[1] == calcItem
          && window.loadingTabs.isEmpty && session.done.contains { $0.contains("passed over by the tab keys") }, "\(String(describing: engine.shown)) \(session.done.suffix(4))")
    // A hosted app the keys come to: shown at once (never held).
    session.sleep = { _ in await Task.yield() }
    let mark = session.done.count
    run { session.cycled(windowId: 1); _ = library.perform("activateTab", ["windowId": 1, "tabId": editItem]) }
    check("supersede: the tab keys on a hosted app: shown at once", engine.shown == edit && !session.done.dropFirst(mark).contains { $0.contains("passed over") },
          "\(String(describing: engine.shown)) \(session.done.dropFirst(mark))")
    run { await engine.quitAll() }

    // The person's own app (running already, not Margin's): its open given up leaves it as it is.
    let w2 = FakeHostWorld()
    let e2 = HostEngine(system: w2, marker: nil, pid: 1)
    e2.options.privateRetire = 0
    e2.options.personWindowWait = 3
    let mine = w2.start("com.apple.Notes", policy: .regular, windows: 0)
    var wanted = true
    w2.onReopen = { _ in wanted = false; return nil }
    let page = HostPlacement(page: CGRect(x: 260, y: 8, width: 1244, height: 933), area: FakeHostWorld.display)
    let r = hostRun { await e2.open(app: .app("com.apple.Notes"), in: page, marginWindow: FakeHostWorld.marginWindow, marginSpace: FakeHostWorld.marginSpace, wanted: { wanted }) }
    if case .failed(.superseded, _)? = r {
        check("supersede: the person's own app, its open given up: left running, never asked to quit", w2.apps[mine] != nil && !w2.calls.contains("terminate \(mine)"), "\(w2.calls.suffix(4))")
    } else {
        check("supersede: the person's own app given up (wanted false at its reopen)", wanted && false, "\(String(describing: r)) \(w2.calls.suffix(4))")
    }
}
