// The host (docs/MARGIN-APP.md phase 3): another app's window shown in Margin's page area. Its types, its
// marker and its options; the engine is HostEngine.swift, the system it runs on HostSystem.swift.
//
// Off unless the host's private calls passed their check (HostCalls.swift). Off, nothing of it runs.

import AppKit
import MarginCore

// What's hosted: an app by its bundle id, or a Safari window (a profile's; nil the default one) in a role
// (docs/PEEK-SPLIT.md §1): the profile's main window (the item shown, as before), its card (the preview card and Quick Tab) or a
// split's pane (1...3: a split's web panes of one profile after the first, which uses the main window).
// Or a Chrome or Edge window (`browserWindow`: the browser's name, `chrome` or `edge`, its copy's profile, and the web
// item it's that item's own window for: margin-core `HostTarget::BrowserItem`, ids `chrome:<profile>@<item>`; nil: the
// profile's one window in its role, `chrome:<profile>#card`), made by its copy as Safari's are, one window per item
// (decisions/2026-12-18-mac-chromium-hosting.md).
// Or a browser's own private window (`privateWindow`: the browser's name and the number Margin gave it, `private:chrome#2`),
// whole, with its toolbar and its tabs: no copy has it, and Margin knows only which window it is (HostPrivate.swift).
nonisolated enum HostTarget: Hashable, Sendable {
    case app(String)
    case safariWindow(String?, SafariRole = .main)
    case browserWindow(String, String, String?, SafariRole = .main)
    case privateWindow(String, Int)

    var id: HostID {
        switch self {
        case .app(let bundle): return HostID(raw: "app:" + bundle)
        case .safariWindow(let profile, let role): return HostID(raw: "safari:" + (profile ?? "") + role.suffix)
        case .browserWindow(let browser, let profile, let item, let role): return HostID(raw: browser + ":" + profile + (item.map { "@" + $0 } ?? role.suffix))
        case .privateWindow(let browser, let n): return HostID(raw: "private:\(browser)#\(n)")
        }
    }
    var privateBrowser: String? { if case .privateWindow(let b, _) = self { b } else { nil } }

    // The browsers whose web items each have a window of their own (margin-core session/choice.rs), and how each is started
    // for them: with no Dock icon and no window of the person's (each engine's: app/engines/<engine>/mac).
    struct ItemBrowser: Sendable, Equatable {
        let id: String, name: String, bundle: String
        var arguments: [String] = []
        var readsWords = false // a word without a dash is an address to open
        // Its extensions run only once it has had a window: it starts with an empty one, closed once its copy has linked.
        var startsWithWindow = false
        // The least a window of its with its toolbar in it takes (measured: Chrome 159 500 by 375, Edge 159 371 high).
        var barred = CGSize(width: 500, height: 375)
    }
    static let itemBrowsers = Browsers.all.filter { !$0.tabbed }.map { b in
        switch b.engine {
        case "chromium": ChromiumBrowser.started(b)
        case "gecko": GeckoSetup.started(b)
        default: ItemBrowser(id: b.id, name: b.name, bundle: b.bundle)
        }
    }
    static func itemBrowser(_ id: String) -> ItemBrowser? { itemBrowsers.first { $0.id == id } }
    static func itemBrowser(bundle: String) -> ItemBrowser? { itemBrowsers.first { $0.bundle == bundle } }
    static func isItemBrowser(bundle: String) -> Bool { itemBrowser(bundle: bundle) != nil }

    // A window a browser's copy made for Margin (Safari's or another browser's): the copy's profile and the window's role.
    var copyWindow: (profile: String?, role: SafariRole)? {
        switch self {
        case .app, .privateWindow: return nil
        case .safariWindow(let p, let role): return (p, role)
        case .browserWindow(_, let p, _, let role): return (p, role)
        }
    }
    // Chrome's, Edge's or Firefox's: its browser's name, its bundle id and the item it's for.
    var itemPage: (browser: String, bundle: String, item: String?)? {
        guard case .browserWindow(let b, _, let item, _) = self else { return nil }
        return (b, Self.itemBrowser(b)?.bundle ?? b, item)
    }
}

// Which of a profile's Safari windows: its main one (one per profile, as before), its card, or a split's pane.
nonisolated enum SafariRole: Hashable, Sendable, CustomStringConvertible {
    case main, card
    case pane(Int) // 1...3, beside its main one; 4 and on for a Margin window on another Desktop (margin-core session/desks.rs)
    // Only ever a split's part: never one a whole page is shown in.
    var isPart: Bool { if case .pane(let n) = self { n % 4 != 0 } else { false } }
    // In the host's id: nothing for main (its id, markers, routes and logs as before), else `#card`, `#pane1`...
    var suffix: String {
        switch self {
        case .main: return ""
        case .card: return "#card"
        case .pane(let n): return "#pane\(n)"
        }
    }
    var description: String { self == .main ? "main" : String(suffix.dropFirst()) }
    // From an id's suffix (`card`, `pane2`); nil: not a role.
    init?(suffix s: Substring) {
        if s == "card" { self = .card; return }
        if s.hasPrefix("pane"), let n = UInt8(s.dropFirst(4)).map(Int.init), n > 0 { self = .pane(n); return }
        return nil
    }
}

// One host. Logged as its bundle id, or "safari:default" / "safari:p<number>" (`#card`, `#pane1`... after it for a
// window in another role): never a profile's name.
nonisolated struct HostID: Hashable, Sendable, Codable, CustomStringConvertible {
    let raw: String
    var description: String {
        // (Chrome's and Edge's: the profile hashed as Safari's, the item, a library id, as it is.)
        if let colon = raw.firstIndex(of: ":"), case let browser = raw[..<colon], HostTarget.itemBrowser(String(browser)) != nil {
            let rest = raw[raw.index(after: colon)...]
            let role = rest.contains("@") ? "" : Self.parts(rest).role?.suffix ?? "" // (the card's)
            let at = rest.firstIndex(of: "@") ?? rest.index(rest.endIndex, offsetBy: -role.count)
            let profile = rest[..<at]
            return "\(browser):p\(profile.utf8.reduce(UInt32(5381)) { ($0 &* 33) &+ UInt32($1) } % 10000)" + rest[at...]
        }
        guard raw.hasPrefix("safari:") else { return raw }
        let (profile, role) = safariParts
        let suffix = role?.suffix ?? ""
        guard !profile.isEmpty else { return "safari:default" + suffix }
        return "safari:p\(profile.utf8.reduce(UInt32(5381)) { ($0 &* 33) &+ UInt32($1) } % 10000)" + suffix
    }
    // A Safari host's profile (as in its id) and its role (nil: main).
    private var safariParts: (profile: String, role: SafariRole?) { Self.parts(raw.dropFirst("safari:".count)) }
    private static func parts(_ rest: Substring) -> (profile: String, role: SafariRole?) {
        guard let hash = rest.lastIndex(of: "#"), let role = SafariRole(suffix: rest[rest.index(after: hash)...]) else { return (String(rest), nil) }
        return (String(rest[..<hash]), role)
    }
    // Its Safari role (main for an app's, and for a main window's id).
    var safariRole: SafariRole { raw.hasPrefix("safari:") ? safariParts.role ?? .main : .main }
}

// A visible host's role in a Margin window's page area (docs/PEEK-SPLIT.md "Words"): `main` (the item shown, at the
// page area unless a split gives it a pane's rect), `pane` (a split's other panes), `card` (the preview card's and Quick Tab's,
// above the rest).
nonisolated enum HostRole: String, Hashable, Sendable { case main, pane, card }

// A host visible in Margin's page area now, as the engine holds it (docs/PEEK-SPLIT.md §1): its rect (nil: the page
// area), its role, its place back to front (`z`, 0 the backmost).
nonisolated struct HostVisible: Equatable, Sendable {
    var rect: CGRect?
    var role: HostRole
    var z: Int
}

// One of a layout's hosts other than main, as it's asked for (`HostEngine.setLayout`): its target, its role, its rect.
nonisolated struct HostExtra: Equatable, Sendable {
    var target: HostTarget
    var role: HostRole
    var rect: CGRect
}

// A visible host's window, as Margin's window is told it (`HostEngine.hostedWindows`): its window, where it should be
// (its rect), its role, its place back to front, whether it's in place (shown at its rect: its hole may open).
nonisolated struct HostShownWindow: Equatable, Sendable {
    var window: Int
    var rect: CGRect // its pane (its hole); the page area for one shown alone
    var role: HostRole
    var z: Int
    var focused: Bool
    // Its window's frame: wider or taller than `rect` for a cut pane (docs/PEEK-SPLIT.md §4b); `rect` otherwise.
    var frame: CGRect = .zero
    var under = false // it's larger than its pane and lies partly under another's window there
}

nonisolated enum HostStep: String, Sendable, Codable {
    case margin = "Margin's Space" // Margin's window isn't in a full-screen Space of its own
    case launch, window
    case ended // it quit while it was starting
    case link // its browser runs, and Margin's copy in it didn't answer
    case extensionOff // Margin's extension is turned off in Safari
    // Margin may not place other apps' windows; `protection`: where macOS keeps that permission from 27.3 on.
    case accessibility, protection
    case safariQuestion // a modal request still needs the person's answer in Safari
    case place
    case quit
    case superseded // its first open given up while its window was awaited: another item was picked in the meantime
    // Its app open outside Margin with a window of the person's own that the open would take (Tirth, 2026-12-07): asked
    // first, nothing taken; Margin's window says so, with Open in Margin (margin-core session/outside.rs).
    case outside
    // A private window the browser doesn't open: turned off in it, by Screen Time, or not for that address (margin-core
    // session/private.rs `why`). Never a normal one in its place.
    case privateOff, privateLimited, privateAddress
}

nonisolated enum HostResult: Equatable, Sendable {
    case shown(HostID, placed: Bool) // placed: its window fits the page area (within 1 pt)
    case failed(HostStep, String)
}

nonisolated enum HostEvent: Equatable, Sendable {
    case opened(HostID, ms: Int)
    case shown(HostID, ms: Int)
    case revealed(HostID) // its window in Margin's Space at the page area mid-way through its show: Margin's window opens onto it
    case parked(HostID)
    case failed(HostID, HostStep, String)
    // The person's own open of its app (the Dock, Spotlight, ⌘-Tab…), its window parked: Margin in front with its item
    // (host/gone.rs `to_margin`; margin-core session/outside.rs `bring_forward`).
    case broughtForward(HostID)
    case unshown(HostID) // parked with nothing in its place: its window is on another Desktop, and can't be brought here alone
    case quitByUser(HostID) // the app quit, not by Margin
    case windowClosed(HostID) // its window went, its app still running
    case closed(HostID)
    case releasedSafariWindow(String?, SafariRole, Int) // leave the document in Safari and forget only its binding
}

nonisolated enum HostPolicy: Equatable, Sendable { case regular, accessory, prohibited }

// A running app, as the engine needs it: `launchedAt` (seconds since 1970) tells a pid used again from the one marked.
nonisolated struct HostApp: Equatable, Sendable {
    let pid: pid_t
    let bundleId: String
    let launchedAt: Double?

    // LaunchServices can refine the launch time while an application starts.
    func identifies(_ current: HostApp?) -> Bool {
        launchedAt != nil && current?.launchedAt != nil && matches(current)
    }

    func matches(_ current: HostApp?) -> Bool {
        guard let current, current.pid == pid, current.bundleId == bundleId else { return false }
        return HostExits.sameLaunch(launchedAt, current.launchedAt)
    }
}

// One of an app's windows, as Accessibility lists it (a standard window, or one whose AXFullScreen is settable).
nonisolated struct HostWindow: Equatable, Sendable {
    let number: Int
    let fullScreen: Bool
    var canFullScreen = true // AXFullScreen settable (no: shown in window mode)
    var resizable = true // AXSize settable (no: a fixed-size window, only moved)
    // Its green button there and enabled (AXZoomButton or AXFullScreenButton): a titled window AppKit's own full-screen
    // rule looks at (a dialog or panel has none). An app with no Dock icon reports its main window as an AXDialog, so
    // the subrole can't tell (seen 2026-11-28, the real-screen suite's implicitFullScreen).
    var zoomable = true
    var minimized = false
    var role: String? = nil // its role and subrole, when found by its number
    var modal = false // a dialog confirmed modal by Accessibility
}

// A Safari window a profile's copy made for Margin (its `newWindow` answer): the copy's id for it, and its bounds as
// the copy's `windows` list has them (top-left coordinates, as the window server's), if it said.
nonisolated struct HostSafariWindow: Equatable, Sendable {
    let id: Int
    let bounds: CGRect?
    var there = false // open before it was asked for: made as its page opened it
}

// A Chrome or Edge item's window with its browser's toolbar, or without it again (`itemToolbar`): its copy's id of it, where
// it is, and how large its page is there (nil: just made).
nonisolated struct HostToolbarWindow: Equatable, Sendable {
    let window: HostSafariWindow
    let page: CGSize?
    var color: NSColor? // its page's own, when it said one
    var behind = false // another tab in front of its page there: an extension's own
}
// What hangs from a page's window, on screen, and how round its corners are: Margin's cover over the toolbar is open there.
nonisolated struct HostHung: Equatable, Sendable {
    let rect: CGRect
    let radius: CGFloat
}

// The crash marker (hosted.json): the apps this Margin started, the browsers' windows its pages are in, and the person's own
// apps it took in with what giving each back needs. Numbers, bundle ids, launch times, frames, and the library's own ids of
// profiles and items: never an address or a title. (A Margin of before 2026-12-23 kept more in it: left out as it's read.)
nonisolated struct HostMarker: Codable, Equatable, Sendable {
    static let fileName = "hosted.json"
    struct App: Codable, Equatable, Sendable {
        var pid: Int32
        var bundleId: String
        var launchedAt: Double?
        // Asked to quit as Margin quit, and still running then (a question about unsaved work, or it lives on in the menu bar):
        // never asked again by the next start, and Margin's still.
        var quitAsked: Bool? = nil
    }
    struct Window: Codable, Equatable, Sendable {
        var number: Int
        var pid: Int32
        var appLaunchedAt: Double? = nil // (a pid used again is never taken for it)
        var bundleId: String? = nil
        var personApp: Bool? = nil // an app the person opened, running before Margin hosted it: never quit (else: a page's, from before)
        var frame: CGRect? = nil // its frame before Margin moved it (top-left coordinates)
        var originalSpace: UInt64? = nil // the Desktop it was on before
        var resizable: Bool? = nil
    }
    // A page's window: whose it is (`browser` none: Safari's), its copy's own id of it, how much of it is above the page, and
    // the items open in it.
    struct Page: Codable, Equatable, Sendable {
        var number: Int
        var pid: Int32
        var browser: String? = nil
        var profile: String? = nil
        var item: String? = nil
        var role: String
        var copy: Int
        var top: Double
        var items: [String] = []
        // (Nil: not one this Margin knows.)
        var target: HostTarget? {
            guard let role = SafariRole(name: role) else { return nil }
            guard let browser else { return .safariWindow(profile, role) }
            return HostTarget.itemBrowser(browser) != nil ? profile.map { .browserWindow(browser, $0, item, role) } : nil
        }
    }
    var pid: Int32 // this Margin's
    var apps: [App] = []
    var windows: [Window] = []
    var pages: [Page]? = nil
    var backAt: Double? = nil // when it took back what the one before it had left
    var pids: Set<Int32> { Set(apps.map(\.pid) + windows.map(\.pid)) }

    // Whether the next Margin takes back what this one left. Not when this one ended soon after doing so itself: what it took
    // back may be what ends it, again and again, so they quit.
    static let soon: TimeInterval = 120
    func isTakenBack(now: Date = Date()) -> Bool { backAt.map { !(0..<Self.soon).contains(now.timeIntervalSince1970 - $0) } ?? true }
    // Whether an app of its is there still, as `app` finds a process: a start then opens Margin's window, or there'd be no way to it.
    func leftSomething(_ app: (pid_t) -> HostApp?) -> Bool {
        isTakenBack() && apps.contains { a in a.quitAsked != true && HostApp(pid: a.pid, bundleId: a.bundleId, launchedAt: a.launchedAt).identifies(app(a.pid)) }
    }

    static func read(_ url: URL) -> HostMarker? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(HostMarker.self, from: data)
    }

    func write(_ url: URL) -> Bool {
        do {
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            let encoder = JSONEncoder()
            encoder.outputFormatting = [.sortedKeys]
            try encoder.encode(self).write(to: url, options: .atomic)
            return true
        } catch { return false }
    }
}

// Where a hosted window goes, as Margin's window works it out (top-left coordinates, as the window server's bounds):
// `page`, the page area (from Margin's own layout, its window its whole width: the theme's frame drawn around it);
// `area`, the display's full-screen area (its frame below the camera housing). `display`: that display's whole frame
// (zero: not known).
nonisolated struct HostPlacement: Equatable, Sendable {
    var page: CGRect
    var area: CGRect
    var display: CGRect = .zero
    static let zero = HostPlacement(page: .zero, area: .zero)
}

// Which of an app's windows is hosted. Seen 2026-11-15 (a stand-alone probe of Dictionary started with no Dock icon):
// the app makes three server windows of the same size and a smaller one, only one of them ordered in (on screen);
// before its activation Accessibility lists all three (AXDialog), after it only the real one (AXStandardWindow), which is
// also its main and focused window. The window server's front window was a spare: moved into Margin's Space, it was
// never listed and the open failed. So, with no per-app rule, in this order:
//   1. Accessibility's main window, else its focused one (their numbers), when readable;
//   2. the window server's window that's on screen (the current Space's, ordered in);
//   3. a window Accessibility lists as a standard one (or one that can go full screen);
//   4. one in a Space (a spare never ordered in is in none);
//   5. the window server's front one (its only one, or nothing tells them apart: said so).
// Never an off-screen window while an on-screen one of the same size is there. Rules 2, 4 and 5 (the window server's
// alone) only when `serverAllowed` (the engine's timing: an app Margin started may still be making its window).
nonisolated enum HostWindowChoice {
    enum Rule: String, Equatable, Sendable {
        case main = "Accessibility's main window"
        case focused = "Accessibility's focused window"
        case onScreen = "the window server's one on screen"
        case standard = "a standard window as Accessibility lists it"
        case inSpace = "the one in a Space (the others in none: never ordered in)"
        case front = "the window server's front one (nothing else told them apart)"
        case only = "its only window by the window server"

        init?(core: String) {
            switch core {
            case "main": self = .main
            case "focused": self = .focused
            case "onScreen": self = .onScreen
            case "standard": self = .standard
            case "inSpace": self = .inSpace
            case "front": self = .front
            case "only": self = .only
            default: return nil
            }
        }
    }

    // An app's windows Margin could host, by the window server: layer 0, drawn, at least 100×100, not `excluded`
    // (hosted already, or minimized), front first, never one drawn nowhere (in a Space by `inSpace`, ordered out by
    // `orderedIn`, while its app isn't `hidden`: a window its app closed and keeps listed; the core's rules, choice.rs).
    static func candidates(_ server: [ServerWindow], pid: pid_t, excluded: (Int) -> Bool = { _ in false }, orderedIn: (Int) -> Bool? = { _ in nil },
                           inSpace: (Int) -> Bool = { _ in false }, hidden: Bool? = nil) -> [ServerWindow] {
        let mine = server.filter { $0.pid == pid }
        guard !mine.isEmpty else { return [] }
        // (Read only when it can count: a hidden app's windows are all ordered out.)
        let out = hidden == false ? mine.map(\.number).filter { orderedIn($0) == false } : []
        var request: [String: Any] = ["type": "candidates", "server": mine.map(\.coreJSON), "pid": Int(pid), "excluded": mine.map(\.number).filter(excluded),
                                      "orderedOut": out, "inSpace": out.filter(inSpace)]
        if let hidden { request["hidden"] = hidden }
        let answer = HostCore.shared.call(request)
        let numbers = (answer["candidates"] as? [NSNumber] ?? []).map(\.intValue)
        let byNumber = Dictionary(mine.map { ($0.number, $0) }, uniquingKeysWith: { a, _ in a })
        return numbers.compactMap { byNumber[$0] }
    }

    // `candidates` (front first; empty: the window server's list didn't read), whether each is in a Space (asked only
    // when the rule that needs it is reached), Accessibility's main and focused windows, the windows it lists as
    // hostable (`standard`). Nil: none chosen (yet).
    static func choose(candidates: [ServerWindow], inSpace: (Int) -> Bool, main: Int?, focused: Int?, standard: [Int], serverAllowed: Bool) -> (number: Int, rule: Rule)? {
        // (Which are in a Space: read only when the last rules can be reached, as the rules read it last.)
        let spaces = serverAllowed && candidates.count > 1 ? candidates.map(\.number).filter(inSpace) : []
        var request: [String: Any] = ["type": "choose", "server": candidates.map(\.coreJSON), "pid": Int(candidates.first?.pid ?? 0), "inSpace": spaces,
                                      "standard": standard, "serverAllowed": serverAllowed, "main": coreOptional(main), "focused": coreOptional(focused)]
        if candidates.isEmpty { request["pid"] = 0 }
        let answer = HostCore.shared.call(request)
        guard let c = answer["choice"] as? [String: Any], let n = (c["number"] as? NSNumber)?.intValue, let rule = (c["rule"] as? String).flatMap(Rule.init(core:)) else { return nil }
        return (n, rule)
    }
}
