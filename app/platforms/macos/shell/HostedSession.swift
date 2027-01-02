// Margin as the app, joined up (docs/WINDOWED-HOSTING.md, docs/MARGIN-APP.md; DECISIONS.md "Margin as the app: the parts
// joined"): the library's items shown in Margin's window by the host engine.
//
// - The library (Library.swift) says what needs a browser or an app (its requests: activateTab, newTab, closeTab,
//   setSpace, openPin, clearToday, restoreArchive); the core's session made here is its sink (inside each perform),
//   and does each one, one at a time, in order.
// - An app item: its app opened by the engine the first time (`.app(bundleId)`: started with no Dock icon, its window placed
//   over the page area; Margin's page area shows a loading animation meanwhile), raised again by the engine after (an
//   instant switch); closed, the engine closes it.
// - A web item in Safari: one hosted Safari window per Safari profile in use (`.safariWindow(profile)`), made by that
//   profile's copy (`newWindow`, asked by the engine once the copy has linked) and shown by the engine; the item is a
//   tab of it (the copy's `hostShow { windowId, itemId, url }`: its tab used again, or made, and brought to the
//   front). Two web items of one profile: a tab switch only, the engine isn't asked. Closed: `hostClose { itemId }`.
//   In Chrome, Edge or Firefox: a popup window per item, made by its browser's copy (`itemWindowType`).
// - Margin's window while hosting: over the whole display (MarginWindowController `onDesktop`), its page drawing its own
//   layout with the sidebar docked (`setHosting`), the engine given the page area from that layout (its placement). The
//   hosted window shows through its page area, a hole while the page card is `shown` (`setHosted`, from the engine's
//   `hostedWindow`). While the engine opens an app for the first time or places it again (`setLoading`, from the engine's
//   `loading`), and while an item's show isn't ready yet (`setShowing`: only after a grace, a switch between prepared
//   windows shows no loader), the page card is opaque with the theme's loader. A press in the page area around a smaller
//   window gives the app the keyboard (`pagePressed`); a field of Margin's letting go of the keys gives them back to the
//   app shown (`fieldClosed`); another window of the app's own is let in front (`others`). Nothing shown any more (closed,
//   quit, put away): the theme's launcher in its page area again.
// - A show asked for is the window's item in front at once (`requested`: the sidebar's switch lands as it's asked,
//   while an app can take seconds to come in), and a show overtaken by a newer one for the same window before it
//   started is skipped (fast clicks don't queue a full switch each).
// - An app picked in the palette (`app.open`): an item of the window's space (the one it has for that app, else a new
//   one, `addItem`), then shown. Safari picked: a new web item instead (a blank page, the space's profile). Chrome
//   and Edge picked: nothing done yet.
// - What the UI draws (`live`): the library's snapshot with the items that have a page (hosted, or a tab of a hosted
//   window) as open tabs of the Margin window they're in (numbered for the UI, which takes only numbers for open
//   tabs: `item(ofTab:)` gives the item back), the one shown in front, so the sidebar highlights it.
//
// - The sidebar's edge dragged while a host is shown (`sidebarResizing`, from the page's word that a change of the
//   width began and that it's over): the hosted window follows each page area of the drag (`follow`: at most one change a
//   display frame, one in flight), the hole the page area as it is meanwhile (`followsPage`), and once it's over the page
//   area it ended on is Margin's (`placeAgain`). What isn't shown is placed for the new page area when it's next shown.
// - A placing again that fails never drops the item (`placeAgain`): its window stays as it is, the theme's frame colour in any
//   gap.
//
// One Margin window hosts at a time (the engine has one page area); the others draw the library as kept items.

import AppKit
import MarginCore

// What the session asks of the host engine (HostEngine.swift; a test's stand-in).
protocol HostedEngine: AnyObject {
    // Opens it, or shows it again if it's hosted (always with Margin's window's placement and Space as they are now).
    // `wanted`: still the item asked for (asked while a new app's window is awaited; false: the open is given up,
    // `.failed(.superseded, …)`, for the item picked since). `asksFirst`: a window of the person's own isn't taken, the
    // open fails `.outside` instead (margin-core host/acquire.rs `asks_first`; the card's Open in Margin opens without).
    func open(app target: HostTarget, in placement: HostPlacement, marginWindow: Int, marginSpace: UInt64, asksFirst: Bool, takeOutside: Bool, wanted: (@MainActor () -> Bool)?) async -> HostResult
    // Its window made ready out of sight, what's shown and its keys left as they are; nil: not, and why.
    func openBehind(_ target: HostTarget, in placement: HostPlacement, marginWindow: Int) async -> (HostID?, why: String)
    func show(_ id: HostID) async -> HostResult
    func close(_ id: HostID) async
    // A row's close: answered once the host is out of sight and the engine's queue let go (an app's: the rest of its
    // close goes on in the background, HostEngine `closeOutOfSight`); a stand-in's, once it's closed.
    func closeOutOfSight(_ id: HostID) async
    func pageRectChanged(_ placement: HostPlacement) async -> Bool
    func parkShown(why: String) async
    var shown: HostID? { get }
    var hasHosts: Bool { get }
    func isHosted(_ id: HostID) -> Bool
    func overToolbar(_ window: Int, _ press: @escaping () async -> Bool) async -> Bool? // (Safari's toolbar in for a moment)
    func overBrowserToolbar(_ window: Int, waits: Double, _ press: @escaping (Int) async -> Int?) async -> Bool? // (Chrome's or Edge's)
    func copyWindow(of number: Int) -> Int?
    func warns(_ id: HostID) async -> Bool // (Safari's own warning over that page)
    var shownWindow: Int? { get } // the window of the host shown in Margin's Space (Margin's window in front of it)
    func activateShown(at point: CGPoint?) async // that app in front (a press in Margin's page area around its window; top-left)
    func hostingSpace(ofWindow number: Int, allowDesktop: Bool) -> UInt64?
    func target(ofWindow number: Int) -> HostTarget?
    func launchedPid(bundleId: String) -> pid_t?
    // Safari, when a profile's link is waited for and it isn't running: started with no Dock icon (HostEngine `start`).
    func start(bundleId: String) async -> HostApp?
    // A window an app opens only to wake a Safari profile's copy, parked out of sight as it appears (HostEngine
    // `hideWoken`): from the menu's press, no more new ones once Margin asks that profile for its own window, released
    // once it's closed.
    func hideWoken(bundleId: String, profile: String)
    func stopHidingWoken(bundleId: String)
    func releaseWoken(bundleId: String)
    // The windows the presses have opened so far (each parked out of sight as it's listed, looked for now): the press's
    // evidence that it took. And whether the app runs at all (nil: not known, a stand-in).
    func wokenWindows(bundleId: String, profile: String) -> Int
    // Those windows as the profile's copy numbers them (each found by its place, alone there); and closed, each by its own
    // number, never another window of the profile's: how many were, how many weren't yet.
    func wokenCopies(profile: String) -> [Int]
    func closeWoken(bundleId: String, profile: String) async -> (closed: Int, left: Int)
    // The menu's press for such a window (`press`, after `hideWoken`): made on the Desktop of Margin's display, under the
    // freeze, when the window would come into full screen in Margin's Space (HostEngine `pressAway`). Returns the press's.
    func pressAway(bundleId: String, _ press: () -> Bool) async -> Bool
    func appRuns(bundleId: String) -> Bool?
    // Whether that process ran on from a Margin that ended without its quit (HostEngine `recover`).
    func ranOn(_ pid: pid_t) -> Bool
    // Recheck the actual launch and its dialogs before each destructive restore cleanup.
    func canCloseRestoredSafari(pid: pid_t) async -> Bool
    // Margin quits (HostEngine `quitAll`): nothing is woken, started or pressed any more.
    var quitting: Bool { get }
    // A drag of the sidebar's edge began (true) or is over (false): true back, the one shown follows it live (HostEngine
    // `dragging`: its tile's rect, a window-mode window's frame); then each page area of the drag (`follow`), at most one
    // change a display frame. False: it doesn't (the page area's changes held until the drag is over, as before).
    func dragging(_ on: Bool) -> Bool
    func follow(_ placement: HostPlacement)
    // The one shown fills the page area as it follows (a tile): the hole is the page area meanwhile. Not (a window-mode
    // window, which can be smaller, centred): the hole its bounds, read again as it moves.
    var shownFillsPage: Bool { get }
    // Several visible hosts (docs/PEEK-SPLIT.md §1, HostEngine `setLayout`, `focus`, `visibleHost`): a whole layout at
    // once (main, the others at their rects in their roles, the focused one); the keys to one of them; the one under a
    // press.
    func setLayout(main: HostTarget, mainRect: CGRect?, extras: [HostExtra], focused: HostID?, in placement: HostPlacement, marginWindow: Int, marginSpace: UInt64, wanted: (@MainActor () -> Bool)?) async -> [HostID: HostResult]
    func focus(_ id: HostID) async -> Bool
    // ...its window made key already (the pane click tap's press): Margin's word only, nothing fronted (HostEngine `focus`).
    func focus(_ id: HostID, fronted: Bool) async -> Bool
    func visibleHost(at point: CGPoint) -> HostID?
    // A split's panes (docs/PEEK-SPLIT.md §4): a drag's frame with every visible host's rect in it, as the page measured
    // them; the page area and those rects taken at the drag's end (or any other change); a host's minimum as learnt.
    func follow(_ placement: HostPlacement, rects: [HostID: CGRect])
    func pageRectChanged(_ placement: HostPlacement, rects: [HostID: CGRect]) async -> Bool
    func minimum(of id: HostID) -> CGSize?
    // A host's window now (its number), nil: none, or gone: a split's pane kept in its window while the split grows
    // (`setPanesCover`'s `window`, margin-core page/cover.rs).
    func window(of id: HostID) -> Int?
    // A window-mode host's window's floor in a split's pane (docs/PEEK-SPLIT.md §4c), nil: none.
    func floor(of id: HostID) -> CGSize?
    // `id` would be shown today's one-host way: no other host visible, it (if visible) main at the page area (HostEngine
    // `alone`). False: a layout of several is up (a split, a card), or it's at a rect of its own: a show of it is a
    // layout of it alone, never only a tab switch in its window.
    func showsAlone(_ id: HostID) -> Bool
    // The hosted windows visible now, and how many of them follow a drag live (a tile, a window-mode window; a plain
    // member is placed again when it's let go): the log's word for a drag.
    func liveFollowers() -> (follow: Int, visible: Int)
    // Every app's windows' known minimum by bundle id (HostEngine `knownAppMinimums`): told to the page for every pane.
    var knownAppMinimums: [String: CGSize] { get }
    // New Safari windows' pages given their window's keys (out of the address field Safari leaves them in, which keeps
    // its full-screen toolbar down over the page), then the layout's focused host given the keys back (HostEngine
    // `focusPages`); nil: none was a Safari window.
    func focusPages(_ ids: [HostID]) async -> String?
    // The screen held from a pick until its show is over (margin-core session/screen.rs, HostEngine `holdPick`): its
    // token; nil: not held. Let go once Margin's page has drawn what it picked (`releasePick`), or after `most` seconds.
    func holdPick(most: Double) -> Int?
    // The next open of it: its window is there already, over the page before, in its place (a page's new tab).
    func comesOver(_ id: HostID)
    func releasePick(_ token: Int) async
    // A Safari window found again by its place (margin-core session/relearn.rs, HostEngine `copyWindowByPlace`): the
    // one window a profile's copy lists where the host's window is; nil: none, or not that sure.
    func copyWindowByPlace(_ id: HostID, profile: String) -> Int?
    // The Safari running (nil: none): whether it's the person's own (margin-core session/outside.rs, HostEngine).
    func safariRun() -> HostSafariRun?
    // Margin without the permission it places windows with (HostEngine); nil: it has it.
    var lacksAccess: HostStep? { get }
    // The browser started hidden with no Dock icon behind Margin's window (margin-core session/start.rs
    // `start_browser_behind`): nil, not started (why said).
    func startBehind(bundleId: String) async -> (app: HostApp?, why: String)
    // Margin's windows on Desktops of their own (margin-core session/desks.rs, HostEngine `Stage`): the one worked on from here
    // on, what each shows staying in view on it; what's in view on one shown there no more; a window that's Margin's no more,
    // where it is; and whether one can be shown on that Desktop with nothing in view on another taken along.
    func turn(to desk: Int, marginWindow: Int) async
    func leave(desk: Int) async
    func forget(_ id: HostID) async
    func comesAlong(_ id: HostID, to desk: Int) -> Bool
}

// The Safari running as the engine reads it: its process, whether it has Margin's hosting arguments, whether Margin
// hosts any window of it (margin-core session/outside.rs `SafariRun`).
struct HostSafariRun: Equatable {
    var pid: pid_t
    var hosting: Bool
    var hosted: Bool
}

// One of a profile's hosted Safari windows: its profile and its role (docs/PEEK-SPLIT.md §1).
struct SafariKey: Hashable {
    let profile: String
    var role: SafariRole
    init(_ profile: String, _ role: SafariRole = .main) { (self.profile, self.role) = (profile, role) }
}
// (A profile's name alone: its main window, as the map was keyed before.)
extension SafariKey: ExpressibleByStringLiteral {
    init(stringLiteral profile: String) { self.init(profile) }
}

// A Margin window's layout while more than one item is visible (docs/PEEK-SPLIT.md §1): its main item (at the page
// area, or `mainRect`: a split's pane), the others with their roles and rects back to front, the focused one.
struct HostedLayout: Equatable {
    struct Extra: Equatable { var item: String; var role: HostRole; var rect: CGRect }
    var main: String
    var mainRect: CGRect?
    var extras: [Extra]
    var focused: String
    // The split it shows (docs/PEEK-SPLIT.md §4: its panes' rects are its page's `<m-pane>`s), nil: none (the preview card).
    var split: String? = nil
    var items: [String] { [main] + extras.map(\.item) }

    // As the core's `layouts` rows have it (session/state.rs `Layout`): its window, and its parts as JSON text, [main,
    // mainRect, [[item, role, rect]], focused, split].
    // (Written by hand: each layout change writes it, and JSONSerialization costs a few times this. Nil: a rect that
    // isn't finite, which the core wouldn't take either.)
    var cells: String? {
        func text(_ s: String) -> String {
            var out = "\""
            for u in s.unicodeScalars {
                switch u {
                case "\"": out += "\\\""
                case "\\": out += "\\\\"
                case _ where u.value < 0x20: out += String(format: "\\u%04x", u.value)
                default: out.unicodeScalars.append(u)
                }
            }
            return out + "\""
        }
        func rect(_ r: CGRect) -> String? {
            let n = [r.origin.x, r.origin.y, r.size.width, r.size.height].map { Double($0) }
            guard n.allSatisfy(\.isFinite) else { return nil }
            return "[" + n.map { "\($0)" }.joined(separator: ",") + "]"
        }
        var parts: [String] = []
        for e in extras {
            guard let r = rect(e.rect) else { return nil }
            parts.append("[\(text(e.item)),\(text(e.role.rawValue)),\(r)]")
        }
        var head = "null"
        if let m = mainRect {
            guard let r = rect(m) else { return nil }
            head = r
        }
        return "[\(text(main)),\(head),[\(parts.joined(separator: ","))],\(text(focused)),\(split.map(text) ?? "null")]"
    }
    static func decode(_ row: CoreRow) -> (Int, HostedLayout)? {
        guard let text = row.s0, let r = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [Any] else { return nil }
        return decode([row.i0] + r)
    }
    private static func decode(_ r: [Any]) -> (Int, HostedLayout)? {
        func rect(_ v: Any?) -> CGRect? {
            guard let n = v as? [Any], n.count == 4, let x = num(n[0]), let y = num(n[1]), let w = num(n[2]), let h = num(n[3]) else { return nil }
            return CGRect(x: x, y: y, width: w, height: h)
        }
        guard r.count == 6, let window = int(r[0]), let main = r[1] as? String, let list = r[3] as? [[Any]], let focused = r[4] as? String else { return nil }
        let extras = list.compactMap { e -> Extra? in
            guard e.count == 3, let item = e[0] as? String, let role = (e[1] as? String).flatMap(HostRole.init(rawValue:)), let r = rect(e[2]) else { return nil }
            return Extra(item: item, role: role, rect: r)
        }
        return (window, HostedLayout(main: main, mainRect: rect(r[2]), extras: extras, focused: focused, split: r[5] as? String))
    }
}

extension HostedEngine {
    func closeOutOfSight(_ id: HostID) async { await close(id) }
    // (A stand-in that doesn't play them: nothing started, nothing hidden.)
    func overToolbar(_ window: Int, _ press: @escaping () async -> Bool) async -> Bool? { nil }
    func overBrowserToolbar(_ window: Int, waits: Double, _ press: @escaping (Int) async -> Int?) async -> Bool? { nil }
    func copyWindow(of number: Int) -> Int? { nil }
    func warns(_ id: HostID) async -> Bool { false }
    func hideWoken(bundleId: String, profile: String) {}
    func stopHidingWoken(bundleId: String) {}
    func releaseWoken(bundleId: String) {}
    func wokenWindows(bundleId: String, profile: String) -> Int { 0 }
    func wokenCopies(profile: String) -> [Int] { [] }
    func closeWoken(bundleId: String, profile: String) async -> (closed: Int, left: Int) { (0, 0) }
    func pressAway(bundleId: String, _ press: () -> Bool) async -> Bool { press() }
    func appRuns(bundleId: String) -> Bool? { nil }
    var quitting: Bool { false }
    func ranOn(_ pid: pid_t) -> Bool { false }
    func dragging(_ on: Bool) -> Bool { false }
    func follow(_ placement: HostPlacement) {}
    var shownFillsPage: Bool { false }
    // (A stand-in with one host at a time: main alone, the others not laid out.)
    func setLayout(main: HostTarget, mainRect: CGRect?, extras: [HostExtra], focused: HostID?, in placement: HostPlacement, marginWindow: Int, marginSpace: UInt64, wanted: (@MainActor () -> Bool)?) async -> [HostID: HostResult] {
        var out = [main.id: await open(app: main, in: placement, marginWindow: marginWindow, marginSpace: marginSpace, asksFirst: false, takeOutside: false, wanted: nil)]
        for x in extras { out[x.target.id] = .failed(.place, "one host at a time") }
        return out
    }
    func focus(_ id: HostID) async -> Bool { false }
    func focus(_ id: HostID, fronted: Bool) async -> Bool { fronted ? false : await focus(id) }
    func visibleHost(at point: CGPoint) -> HostID? { nil }
    func follow(_ placement: HostPlacement, rects: [HostID: CGRect]) { follow(placement) }
    func pageRectChanged(_ placement: HostPlacement, rects: [HostID: CGRect]) async -> Bool { await pageRectChanged(placement) }
    func minimum(of id: HostID) -> CGSize? { nil }
    func window(of id: HostID) -> Int? { nil }
    func floor(of id: HostID) -> CGSize? { nil }
    func showsAlone(_ id: HostID) -> Bool { true }
    func liveFollowers() -> (follow: Int, visible: Int) { (shownFillsPage ? 1 : 0, shown == nil ? 0 : 1) }
    var knownAppMinimums: [String: CGSize] { [:] }
    func focusPages(_ ids: [HostID]) async -> String? { nil }
    func holdPick(most: Double) -> Int? { nil }
    func comesOver(_ id: HostID) {}
    func holdPick() -> Int? { holdPick(most: 0.5) }
    func releasePick(_ token: Int) async {}
    func copyWindowByPlace(_ id: HostID, profile: String) -> Int? { nil }
    func start(bundleId: String) async -> HostApp? { nil }
    // (A stand-in hosts no Safari, and places what it has.)
    func safariRun() -> HostSafariRun? { nil }
    var lacksAccess: HostStep? { nil }
    func startBehind(bundleId: String) async -> (app: HostApp?, why: String) { (nil, "no engine to start it") }
    // (All of a stand-in's windows are on the one Desktop.)
    func turn(to desk: Int, marginWindow: Int) async {}
    func leave(desk: Int) async {}
    func forget(_ id: HostID) async {}
    func comesAlong(_ id: HostID, to desk: Int) -> Bool { true }
}

extension HostEngine: HostedEngine {}

// The browser web items open in (UserDefaults `MarginDefaultBrowser`, decided 2026-11-16, default "safari";
// Settings › Browser sets it), by the setting's value: the core's table (session/choice.rs `default_browser`): Safari,
// Chrome, Edge or Firefox. An unsupported value: Safari, said.
enum DefaultBrowser {
    static let key = "MarginDefaultBrowser"
    static func resolve(_ value: String?) -> (name: String, bundleId: String) {
        let out = SessionRules.call(["rule": "defaultBrowser", "setting": value ?? NSNull()])
        if out["supported"] as? Bool != true { Diagnostics.note("hosted: the default browser setting (\(value ?? "")) isn't supported yet: Safari") }
        return (out["name"] as? String ?? "safari", out["bundleId"] as? String ?? safariIdentifier)
    }
    // Where a file handed to Margin opens (an HTML file from the Finder): in that browser, Safari if it's gone.
    static func forFiles(setting: String?, at: (String) -> URL?) -> URL? { at(resolve(setting).bundleId) ?? at(safariIdentifier) }
}

// One of Margin's windows, as the session drives it (MarginWindowController; a test's stand-in).
protocol HostedWindow: AnyObject {
    var id: Int { get }
    var openedFrom: Int? { get } // opened by ⌘N from that window (its id), nil: not
    var wasOn: (space: String, more: Bool)? { get } // back after a restart, on that space; more of them after it
    var isPrivate: Bool { get } // a private window (⇧⌘N): private pages only, in memory only
    var desk: Int { get } // which of Margin's Desktops it's on (OwnDesktop `all`)
    var number: Int { get } // the window server's
    var isFullScreen: Bool { get }
    var hostedPlacement: HostPlacement? { get } // the page area and the display's area while hosting; nil until measured
    // The page area as its page draws it now, not hosting (the launcher's), in full screen, measured at its size; nil
    // until then. A window prepared out of sight is placed there: hosting's own rect when the sidebar is docked in both
    // (Keep open); a hidden sidebar's wider page area means its first show places it again (the engine says so).
    var idlePlacement: HostPlacement? { get }
    var pageAreaWhyNot: String { get } // why there's none yet, for the log
    // Its page asked to measure where `<m-page>` sits now (a size it took without a frame drawn since: no resize event).
    func remeasure()
    func toFullScreen()
    var fullScreenState: String { get } // for the log
    var layoutMode: String? { get } // the mode of the page's last layout
    // While hosting: its own layout, the sidebar docked, no launcher in the page area (the hosted window shows there).
    func setHosting(_ on: Bool)
    // An app opening or placed again in the page area (its name), nil: none: the page card `loading` at once. `app`:
    // the bundle id whose icon the loader shows (the app's; the browser's for a web item), the page's to look up.
    func setLoading(_ label: String?, app: String?)
    // An item being shown and not ready yet (its name), nil: it is: `loading` only if that takes longer than a grace
    // (`pace`, the core's: a quick switch's grace is longer); slow: known to take a while (the last item, at launch):
    // `loading` at once. `app` as setLoading's.
    func setShowing(_ label: String?, app: String?, pace: ShowPace)
    // The items loading, by the UI's numbers for them: the theme's loading bar on the page card's edge for the one in
    // front, and each one's row (host-app.ts `loading`, as a browser copy's `loading` push draws it over a browser).
    func setLoadingTabs(_ numbers: [Int])
    func setHosted(_ number: Int?) // the hosted window shown in its page area (this window in front of it), nil: none
    // A hosted window its row's close took out of sight (HostEngine's `Hide`): its hole closed at once, never kept (the
    // core's page `hosted_closed`). Said before the window stops being the one hosted.
    func closeHole(of number: Int)
    func coverOnScreen() async // its page area's cover (`setLoading`) on the screen, not only committed: returns once it is
    func hostedMoved() // that window was placed again, or kept where it was: its bounds read again
    func followsPage(_ on: Bool) // the hosted window follows a drag live: the hole is the page area as it is meanwhile
    // Not hosting, its item hosted in another Margin window or parked: the card ("… is in another window. Click to show it here.", faded), nil: none.
    // `picture`: a web item's page as Safari last showed it (a data URL, the copy's `hostPicture`), drawn faded under
    // the card's words; nil: the card alone. In memory only, never logged.
    func setElsewhere(_ label: String?, app: String?, picture: String?)
    // Its item's app has only minimized windows (2026-12-03): the page card says so, with a click to bring it
    // back when `restorable`; nil: no card.
    func setMinimized(_ label: String?, app: String?, restorable: Bool)
    // Its item's app is open outside Margin, a window of the person's own that its open would have taken (2026-12-07):
    // the page card says so, with Open in Margin; nil: no card. `why`: a browser asked to quit for it, and what
    // that waits for (margin-core session/outside.rs `outside_stage`).
    func setOutside(_ label: String?, app: String?, why: String?)
    // Its item couldn't be shown: the page card says so, and why (margin-core session/failed.rs); nil: no card.
    func setFailed(_ label: String?, app: String?, why: String?)
    // Left for another Margin window, that one's item in its place by now: nothing hosted here, its card (nil: its launcher).
    func leave(_ label: String?, app: String?)
    // Brought in front, Margin the front app (the person's own open of an app it hosts: margin-core session/outside.rs
    // `bring_forward`). Mechanism.
    func bringToFront()
    // Margin's start held up (its default browser not ready within `startupWait`, or its extension didn't connect):
    // what's wrong, in Margin's words, drawn on the start screen with Try Again and Continue Without Safari; nil: not.
    func setStartupStuck(_ why: String?)
    // The browser's copy asked to show its item is slow, or no longer (its loader says so; gone with the item). Mechanism.
    func setCopySlow(_ on: Bool)
    func cover(_ number: Int?) // a window of the engine's in its Space not shown yet (a new app's, read), nil: no more
    func yield(to number: Int?) // another app's window opened in its Space: let in front until it's gone (nil)
    // One of Margin's own pages (ItemTarget.margin: "settings") in its page area while nothing's hosted there, nil: the
    // launcher. Its page draws it (ui/host-app.ts `marginPage`); hosting covers it, as it covers the launcher.
    func setMarginPage(_ page: String?)
    func push(_ json: String)
    // Every visible host's window while more than one is (docs/PEEK-SPLIT.md §1: its holes), [] when one is again.
    func setVisibleHosts(_ list: [HostShownWindow])
    // Where its page draws the preview card page (the theme's <m-preview-page>, top-left screen points), nil: none drawn.
    var cardRect: CGRect? { get }
    // A split shown (docs/PEEK-SPLIT.md §4): the panes its page laid out in `<m-page>`, each by its item with its box on
    // the screen (top left), in the split's order (nil: none); each pane's window's minimum told to it (its item's id).
    var paneLayout: (split: String, panes: [PagePane])? { get }
    func setPaneMinimums(_ minimums: [String: CGSize])
    // Each pane's floor (docs/PEEK-SPLIT.md §4c: a window-mode window's own size, its item's id): its page never lays
    // that pane out below it and its divider stops there.
    func setPaneFloors(_ floors: [String: CGSize])
    // Every app's windows' known minimum (its bundle id, `web` for the web pages Safari hosts), whether a window of it is
    // open or not: its page lays no pane below its app's and refuses a pane that can't fit before anything is opened.
    func setAppMinimums(_ minimums: [String: CGSize])
    // A split's pane whose window is opening beside the panes shown (its item, its name, the app whose icon its loader
    // shows), nil: none: its page draws a loader over that pane's box only, the others stay shown and usable.
    func setPaneLoading(_ item: String?, label: String?, app: String?)
    // A split's panes kept in it whose window didn't open (their items; []: none): their boxes say so on its page, with a
    // way to try again (the core's, session/layouts.rs).
    func setPanesUnopened(_ items: [String], whys: [String: String])
    // A split's panes covered by their own loaders while its windows come (margin-core session/screen.rs
    // `PickHold::Panes`): the session's list as JSON (`[{ item, label, app, hold }]`; `[]`: over). Its page core draws
    // the split shown with no hole but each pane's window said since, and its page each pane's loader until then.
    func setPanesCover(_ json: String)
    // The keys an app reads as it starts held as Margin is to start it (their symbols, margin-core host/keys.rs; nil:
    // none): its page's loader says to let go of them to open `app` (its name), the start waits for them.
    func setKeysHeld(_ keys: [String]?, app: String?)
    // Its page in the core (Margin's own window's PageCore) with its content's and display's frames now: what the
    // session reads at each frame of a drag, typed (docs/CORE-REFACTOR.md step 3 part 7). Nil: a window with no page in
    // the core (a test's), read through `hostedPlacement` and `paneLayout`.
    var pageFrame: (page: OpaquePointer?, content: CGRect, display: CGRect?)? { get }
    // The last push it was given that changes what its page area shows and that its page hasn't said it drew yet (a
    // number, core page/drawn.rs); nil: nothing to wait for (every one drawn, or a page whose frames won't come). A
    // switch's freeze waits until `drawnThrough` it (HostEngine `layoutDrawn`).
    func layoutMark() -> Int?
    func drawnThrough(_ mark: Int) -> Bool
}

// (A window with no screen of its own, the tests': its cover there at once.)
extension HostedWindow {
    func coverOnScreen() async {}
}

extension HostedWindow {
    var desk: Int { 0 }
    var openedFrom: Int? { nil }
    var wasOn: (space: String, more: Bool)? { nil }
    var isPrivate: Bool { false }
    var pageFrame: (page: OpaquePointer?, content: CGRect, display: CGRect?)? { nil }
    func layoutMark() -> Int? { nil }
    func drawnThrough(_ mark: Int) -> Bool { true }
    func setShowing(_ label: String?) { setShowing(label, app: nil, pace: .usual) }
    func setShowing(_ label: String?, slow: Bool) { setShowing(label, app: nil, pace: slow ? .slow : .usual) }
    func setShowing(_ label: String?, app: String?) { setShowing(label, app: app, pace: .usual) }
    func setShowing(_ label: String?, app: String?, slow: Bool) { setShowing(label, app: app, pace: slow ? .slow : .usual) }
    func setLoading(_ label: String?) { setLoading(label, app: nil) }
    func followsPage(_ on: Bool) {}
    func setElsewhere(_ label: String?, app: String?, picture: String?) {}
    func setElsewhere(_ label: String?, app: String?) { setElsewhere(label, app: app, picture: nil) }
    func setMinimized(_ label: String?, app: String?, restorable: Bool) {}
    func setOutside(_ label: String?, app: String?, why: String?) {}
    func setFailed(_ label: String?, app: String?, why: String?) {}
    func leave(_ label: String?, app: String?) { setElsewhere(label, app: app); setHosted(nil); setShowing(nil); setHosting(false) }
    func bringToFront() {}
    func setStartupStuck(_ why: String?) {}
    func setMarginPage(_ page: String?) {}
    func setVisibleHosts(_ list: [HostShownWindow]) {}
    var cardRect: CGRect? { nil }
    var paneLayout: (split: String, panes: [PagePane])? { nil }
    func setPaneMinimums(_ minimums: [String: CGSize]) {}
    func setPaneFloors(_ floors: [String: CGSize]) {}
    func setAppMinimums(_ minimums: [String: CGSize]) {}
    func setPaneLoading(_ item: String?, label: String?, app: String?) {}
    func setPanesUnopened(_ items: [String], whys: [String: String]) {}
    func setPanesCover(_ json: String) {}
    func setKeysHeld(_ keys: [String]?, app: String?) {}
}


extension MarginWindowController: HostedWindow {
    var number: Int { window.windowNumber }
    var layoutMode: String? { layout?.mode }
    var pageAreaWhyNot: String {
        if !hosting { return "not hosting" }
        guard let layout else { return "no layout from its page" }
        if !isFullScreen { return "not in full screen" }
        if layout.mode != "fullscreen" { return "its last layout is a \(layout.mode) one" }
        if !layout.hosted && !layout.outside { return "its page hasn't measured its layout for hosting yet (its last one is the launcher's)" }
        let content = contentFrame, view = webView.frame.size
        func size(_ s: CGSize) -> String { "\(Int(s.width))×\(Int(s.height))" }
        return "no layout at its size yet (its page measured at \(Int(layout.width))×\(Int(layout.height)), its content \(size(content.size)), its web view \(size(view)))"
    }
    func toFullScreen() { if !isFullScreen { toggleFullScreen() } }
}

// The extension's Safari copies, as the session asks them (the shell's links; a test's stand-in). `profile`: the
// copy's own id (its link key's second part).
protocol HostedLinks: AnyObject {
    func safariProfiles() -> [String] // the Safari copies linked now
    func request(profile: String, _ type: String, _ payload: JSONObject) async -> (result: JSONObject?, error: String?)
    // A profile with no window has no copy running: one of its windows opened from Safari's own File › New Window menu
    // (Accessibility), so its copy starts and links. False: it couldn't be asked.
    // `pressed`: Safari's menu had the profile's item, and it was pressed (false: none by that name, Margin doesn't know
    // the profile's name: Safari's profiles unreadable), told on the main thread once Accessibility answered.
    func openProfileWindow(_ profile: String, pressed: @escaping @MainActor (Bool) -> Void) -> Bool
    // That profile's windows, as its copy lists them.
    func windowIds(of profile: String) -> [Int]
    // Its windows that were there before its copy started (Safari restored them at launch), once its copy has listed its
    // windows; nil: not listed yet.
    func restoredWindowIds(of profile: String) -> [Int]?
    // The epoch of that profile's link now (a new link: a new epoch), nil: not linked.
    func linkEpoch(of profile: String) -> String?
    // A request the session may give up (`asked`: its command's id, session/mod.rs `Command::Ask`), else as `request`;
    // `cancel` gives it up (the session's `Command::Cancel`, its pick overtaken): the link's `cancel`, the copy told, the
    // request returning at once. Mechanism only: the core decides when.
    func request(profile: String, _ type: String, _ payload: JSONObject, asked: UInt64?) async -> (result: JSONObject?, error: String?)
    func cancel(profile: String, asked: UInt64)
    // How long that profile's copy has been slow (the link's `slow`: its oldest request not acked, in seconds), nil: it
    // isn't, or it's not linked. The session's feedback only.
    func slow(of profile: String) -> Double?
    // Chrome's or Edge's copies linked now (`chrome`, `edge`): their profiles (their own ids).
    func browserProfiles(_ browser: String) -> [String]
    // The browser's own id for a profile, as last read from its files (nil: not read).
    func browserServerId(_ browser: String, _ profile: String) -> String?
}

extension HostedLinks {
    func browserProfiles(_ browser: String) -> [String] { browser == "safari" ? safariProfiles() : [] }
    func browserServerId(_ browser: String, _ profile: String) -> String? { nil }
}

// Which of a browser's profiles the pages that name none open in: the first one used, from then on, so a page is never signed in
// to another account from one start to the next (which one links first differs). While it isn't linked and another is, it's
// waited for a moment; still not there, its profile is gone or closed, and that other one is kept from then on.
final class BrowserCopyKept {
    static let key = "MarginBrowserProfiles" // { browser: its copy's id }
    var read: () -> [String: String]
    var write: ([String: String]) -> Void
    private var missing: [String: Double] = [:] // since when another was there without it

    init(read: @escaping () -> [String: String], write: @escaping ([String: String]) -> Void) { (self.read, self.write) = (read, write) }
    // (A test's, the harness's: in memory only.)
    convenience init() {
        var kept: [String: String] = [:]
        self.init(read: { kept }, write: { kept = $0 })
    }
    static func appDefaults() -> BrowserCopyKept {
        BrowserCopyKept(read: { UserDefaults.standard.dictionary(forKey: key) as? [String: String] ?? [:] }, write: { UserDefaults.standard.set($0, forKey: key) })
    }

    func pick(_ browser: String, linked: [String], now: Double, wait: Double) -> String? {
        guard let first = linked.min() else { missing[browser] = nil; return nil }
        var all = read()
        if let its = all[browser], its != first {
            if linked.contains(its) { missing[browser] = nil; return its }
            let since = missing[browser] ?? now
            missing[browser] = since
            if now - since < wait { return nil }
        }
        missing[browser] = nil
        if all[browser] != first { all[browser] = first; write(all) }
        return first
    }
}

final class HostedSession {
    struct Options {
        var firstCopiesPace = 10.0 // a Safari with no copy linked yet: its own copies' turn before its menu is pressed for a profile
        var pressPace = 2.0 // Safari's menu pressed again after this (times the presses so far) while no window came of one
        var wakeFrontWait = 0.5 // Safari active before a press: Margin made the active app first, waited for this at most
        var wakePresses = 4 // ...this many presses at most, each opening nothing: given up
        var linkSayEvery = 5.0 // a profile's copy still not linked: said this often
        var fullScreenWait = 6.0 // Margin's window into full screen
        var hostsWindowed = false
        var pageWait = 3.0 // its page area measured (its layout in full screen, hosting)
        var every = 0.05
        var safariBundles = Set(Browsers.all.filter(\.tabbed).flatMap(\.bundles))
        var closesRestoredSafariWindows = true // (2026-11-15) a Safari Margin started: its restored windows closed
        var preparesBrowser = true // (2026-11-16) the default browser's window made ready out of sight at launch
        var prepareWindowWait = 30.0 // a Margin window in full screen with its page area measured, at launch
        var refitRetryAfter = 1.5 // a placing again that left the window out of full screen: shown again once, this long after
        var resumesLast = true // (2026-11-17) at launch, the item the window showed last is shown again, behind the loader
        var startupWait = 15.0 // (2026-11-18) at launch, how long the default browser's start holds the item shown last
        var pictureWait = 0.4 // a web item's picture for its card in the other window, asked before its window leaves: no longer
        var wokenLate = 3.0 // closed this soon after the link, the profile's windows that came since are the press's too
        var wokenGrace = 5.0 // a window opened to wake a profile, still open this long after its copy linked with no request under way: closed
        var restoredWait = 3.0 // a Safari Margin started: its restored windows of a profile just linked, closed and waited for (with their full-screen Spaces) at most this long
        var cycleWindow = 1.0 // (2026-11-20) a pick this soon after the next/previous-tab key in its window: a cycle's
        var cycleHold = 0.35 // ...an app not running yet held this long before it's started: one only passed over is never started
        var paneIdle = 900.0 // (docs/PEEK-SPLIT.md §4) a split's pane window of a profile unused this long: closed
        var quitWait: Double? // the engine's own (HostEngine.Options.quitWait), set as they're joined: at quit, a copy's request it waits for no longer
        // (decisions/2026-12-18-mac-chromium-hosting.md) Chrome's and Edge's web items hosted too, each in a window of its
        // own (margin-core `Options::browsers`, `item_windows`), in the browser's first copy linked when their space
        // names no profile (`browser_copy`); a browser Margin starts for them: its copy waited for this long.
        var browsers = Browsers.all.map(\.id)
        var itemWindows = HostTarget.itemBrowsers.map(\.id)
        var itemWindowType = "popup" // (no tabs and no address field: over the page area as a page of Safari's, HostBrowser.swift)
        var browserLinkWait = 30.0
        var keptCopyWait = 4.0 // the copy pages open in, not linked while another of that browser's is: waited for this long
        var privateCloseWait = 2.5 // a private window closes: each page of it waited for this long, one still there asks something
        var privateWindows = true // a browser's own private window shown as an item of Margin's (HostPrivate.swift)
        var readyAhead = false // Safari's windows made before their pages are asked for (HostSafari.swift `makeAhead`)
    }

    // Where an item's page is: its host, and for a web item its profile.
    struct OpenItem: Equatable {
        let host: HostID
        let profile: String?
    }

    static let defaultSafariProfile = BrowserProfiles.defaultProfile // the default profile's copy

    // (The Swift struct the tests change after init; each change sent whole to the core, which reads what its flows use.)
    var options: Options { didSet { drive(core.input(["type": "options", "options": options.json])) } }
    let library: Library
    let engine: HostedEngine
    let links: HostedLinks
    var copiesKept = BrowserCopyKept()
    // A Margin window by its id, or (nil) the one in front; every Margin window's id.
    var window: (Int?) -> HostedWindow? = { _ in nil }
    var windowIds: () -> [Int] = { [] }
    // An installed app's name (the catalog's), for a new app item.
    var appName: (String) -> String? = { _ in nil }
    // The live state changed (what's open, what's shown): the windows draw again.
    var onChange: (() -> Void)?
    // A call into the core is over, before anything it asks for starts: what it changed is drawn while that goes on (an
    // engine's first step can hold the main thread).
    var onCallOver: (() -> Void)?
    var sleep: (Double) async -> Void = { try? await Task.sleep(nanoseconds: UInt64($0 * 1_000_000_000)) }
    var now: () -> Double = { ProcessInfo.processInfo.systemUptime }
    // Whether Margin is the active app, and making it so again (a browser's window made ready may take the focus).
    var marginActive: () -> Bool = { false }
    var activateMargin: () -> Void = {}
    var inviteSafari: () -> Void = {}
    // Whether Margin's extension is on in that profile of Safari's (CardFixes; nil: not known, a test's), told when it's read.
    var readSafariExtension: (_ profile: String, @escaping (Bool?) -> Void) -> Void = { $1(nil) }
    // What a browser's own files say of Margin in it (ChromiumSetup, GeckoSetup; nil: not read, a test's), read off the main thread.
    var browserSilent: ((String) -> Void)?
    var browserFiles: (String) async -> ChromiumSetup.Files? = { _ in nil }
    // A Margin window's card for an item that couldn't be shown (nil why: gone, or none to tell), and its app: what in macOS is
    // in the way is watched while it's up (CardFixes.swift).
    var onFailedCard: ((Int, String?, String?) -> Void)?
    // A private window to be opened in that browser, open outside Margin: by its own menu, there (ShellBrowsers.swift).
    var onPrivateOutside: ((String) async -> PrivateMenu)?
    var onPrivateAccess: ((String, Bool) -> Void)?
    // Whether Safari is the active app (one of its windows shown, the keys in it).
    var safariActive: () -> Bool = { false }

    // Each Margin window's item shown; each item with a page; each Safari profile's hosted window (the copy's id).
    // (The core's, core/session/state.rs: read again only when its revision changed, written as the difference, both
    // as typed rows.)
    private(set) var shown: [Int: String] {
        get { field(.shown) { Self.intText($0) } }
        set { setMap(.shown, old: shown, newValue) { CoreRow(i0: $0, s0: $1) } }
    }
    private(set) var open: [String: OpenItem] {
        get { field(.open) { rows in Dictionary(rows.compactMap { r in r.s0.flatMap { i in r.s1.map { (i, OpenItem(host: HostID(raw: $0), profile: r.s2)) } } }, uniquingKeysWith: { a, _ in a }) } }
        set { setMap(.open, old: open, newValue) { CoreRow(s0: $0, s1: $1?.host.raw, s2: $1?.profile) } }
    }
    // (Each profile's hosted windows by role, docs/PEEK-SPLIT.md §1: its main one, its card, a split's panes.)
    private(set) var safariWindows: [SafariKey: Int] {
        get {
            field(.safariWindows) { rows in
                Dictionary(rows.compactMap { r in r.s0.flatMap { p in r.s1.flatMap(SafariRole.init(name:)).map { (SafariKey(p, $0), r.i0) } } }, uniquingKeysWith: { a, _ in a })
            }
        }
        set { setMap(.safariWindows, old: safariWindows, newValue) { CoreRow(i0: $1 ?? 0, s0: $0.profile, s1: $0.role.description) } }
    }
    // Each Margin window's layout while more than its item shown is visible (the preview card, a split's panes): main, the
    // others with their roles and rects, the focused one (`shown[w]`). None: one item shown, as before. (The core's
    // field, `layouts`, its flows' (layouts.rs, card.rs); written here only by a press that focuses a pane.)
    private(set) var layout: [Int: HostedLayout] {
        get { field(.layouts) { rows in Dictionary(rows.compactMap { HostedLayout.decode($0) }, uniquingKeysWith: { a, _ in a }) } }
        set { setMap(.layouts, old: layout, newValue) { w, l in CoreRow(i0: w, s0: l?.cells) } }
    }
    private(set) var hostingWindow: Int? {
        get { field(.hostingWindow) { $0.first?.i0 } }
        set { setOne(.hostingWindow, old: hostingWindow, newValue) { CoreRow(i0: $0) } }
    }
    // Each Margin window's own page shown (ItemTarget.margin's page: Settings), drawn by the window itself.
    var marginPages: [Int: String] { field(.marginPages) { Self.intText($0) } }
    // Each Margin window's item shown when macOS took the window out of full screen: hosted again once it's back in.
    // (The core's: the start writes it too.)
    private(set) var resume: [Int: String] {
        get { field(.resume) { Self.intText($0) } }
        set { setMap(.resume, old: resume, newValue) { CoreRow(i0: $0, s0: $1) } }
    }
    // The item each host is being shown for (the loading bar's own, the core's: core/session/loading.rs), each web
    // item's tab in its Safari window (the copy's id, from hostShow).
    private var showing: [HostID: String] { field(.showing) { Self.hostText($0) } }
    private(set) var safariTabs: [String: Int] {
        get { field(.safariTabs) { rows in Dictionary(rows.compactMap { r in r.s0.map { ($0, r.i0) } }, uniquingKeysWith: { a, _ in a }) } }
        set { setMap(.safariTabs, old: safariTabs, newValue) { CoreRow(i0: $1 ?? 0, s0: $0) } }
    }
    // Each web item's tab's sound, as its profile's copy says (its `hostSound` push): playing, muted. (None: quiet.)
    private(set) var safariAudio: [String: (audible: Bool, muted: Bool)] {
        get {
            field(.safariAudio) { rows in
                Dictionary(rows.compactMap { r -> (String, (audible: Bool, muted: Bool))? in r.s0.map { ($0, (audible: r.b0, muted: r.b1)) } }, uniquingKeysWith: { a, _ in a })
            }
        }
        set {
            let old = safariAudio
            var put: [CoreRow] = []
            for (k, v) in newValue {
                if let o = old[k], o.audible == v.audible, o.muted == v.muted { continue }
                put.append(CoreRow(b0: v.audible, b1: v.muted, s0: k))
            }
            write(.safariAudio, newValue, puts: put, dels: old.keys.filter { newValue[$0] == nil }.map { CoreRow(s0: $0) })
        }
    }
    // Each Margin window's item asked to be shown and not shown yet (the newest): drawn in front at once.
    var requested: [Int: String] {
        get { field(.requested) { Self.intText($0) } }
        set { setMap(.requested, old: requested, newValue) { CoreRow(i0: $0, s0: $1) } }
    }
    // The first run: with no space, one made to start in; a Margin window's page drawn: its editor opened there, the
    // first time (the core's: core/session/first_run.rs).
    func firstRun() { drive(core.input(["type": "firstRun"])) }
    func pageDrawn(_ w: HostedWindow) {
        hold(w)
        drive(core.input(["type": "pageDrawn", "window": w.id]))
    }
    // What was done, newest last (the tests read it; numbers, item ids and bundle ids only): the core's, the last 200.
    var done: [String] {
        let rev = core.rev(.done)
        if rev != doneKept.rev { doneKept = (rev, core.done) }
        return doneKept.lines
    }
    private var doneKept: (rev: UInt64, lines: [String]) = (0, [])
    // The preview cards and Quick Tab (HostedPeek.swift, docs/PEEK-SPLIT.md §2, §3): each profile's card and the Margin
    // windows with Quick Tab's field up, the core's (core/session/card.rs: a card's row its profile and its parts as
    // JSON text, read again only when one changed); the card whose window's first open is under way (its own loader,
    // never the page card's: the loading bar's, part 8).
    var cards: [String: PeekCard] { field(.cards) { rows in Dictionary(rows.compactMap { PeekCard(row: $0) }.map { ($0.profile, $0) }, uniquingKeysWith: { a, _ in a }) } }
    var littleArcs: [Int: String] { field(.littleArcs) { Self.intText($0) } }

    init(library: Library, engine: HostedEngine, links: HostedLinks, options: Options = Options()) {
        self.library = library
        self.engine = engine
        self.links = links
        self.options = options
        core = SessionCore(library: library, options: options.json)
        core.owner = self
        takeLibraryRequests()
    }

    // The session the library's requests' sink in the core (from its start; again, of several sessions over one
    // library: the tests' rigs): a perform's requests reach it inside the perform, and one Swift makes itself, outside
    // the session's calls, then has what they left answered here.
    func takeLibraryRequests() {
        core.takeRequests()
        library.onRequests = { [weak self] in self?.edited() }
    }

    // ---- the core (core/session/, SessionCore.swift: docs/CORE-REFACTOR.md step 3) ----

    // The session's object in margin-core: the one queue the core's flows and the Swift's jobs take their turns in, the
    // state they share, the log. Its ports (`port`, `now`) call back here during a call.
    let core: SessionCore
    // The core's fields as last read, by their revisions (`field`): read again only when one changed there, and
    // written as the difference (`setMap`, `setOne`), the value written kept with the revision it made. Rows
    // both ways, no JSON.
    private var cache: [UInt32: (rev: UInt64, value: Any)] = [:]
    private func field<T>(_ f: SessionCore.Field, _ decode: ([CoreRow]) -> T) -> T {
        let rev = core.rev(f)
        if let c = cache[f.rawValue], c.rev == rev, let v = c.value as? T { return v }
        let v = decode(core.rows(f))
        cache[f.rawValue] = (rev, v)
        return v
    }
    // (What's gone first, then what's put, as a field's edit always did.)
    private func write<T>(_ f: SessionCore.Field, _ value: T, puts: [CoreRow], dels: [CoreRow]) {
        guard !puts.isEmpty || !dels.isEmpty else { return }
        var rev: UInt64 = 0
        for d in dels { rev = core.edit(f, del: true, d) }
        for p in puts { rev = core.edit(f, del: false, p) }
        cache[f.rawValue] = (rev, value)
        // (An item asked for in a window: the start screen held up re-checks on it, in the next turn.)
        if f == .requested, core.ready { runSoon() }
    }
    private func setMap<K: Hashable, V: Equatable>(_ f: SessionCore.Field, old: [K: V], _ new: [K: V], row: (K, V?) -> CoreRow) {
        write(f, new, puts: new.filter { old[$0.key] != $0.value }.map { row($0.key, $0.value) }, dels: old.keys.filter { new[$0] == nil }.map { row($0, nil) })
    }
    private func setOne<V: Equatable>(_ f: SessionCore.Field, old: V?, _ new: V?, row: (V) -> CoreRow) {
        guard old != new else { return }
        write(f, new, puts: new.map { [row($0)] } ?? [], dels: new == nil ? [CoreRow()] : [])
    }
    private static func intText(_ rows: [CoreRow]) -> [Int: String] {
        Dictionary(rows.compactMap { r in r.s0.map { (r.i0, $0) } }, uniquingKeysWith: { a, _ in a })
    }
    private static func hostText(_ rows: [CoreRow]) -> [HostID: String] {
        Dictionary(rows.compactMap { r in r.s0.flatMap { h in r.s1.map { (HostID(raw: h), $0) } } }, uniquingKeysWith: { a, _ in a })
    }
    private static func texts(_ rows: [CoreRow]) -> Set<String> { Set(rows.compactMap(\.s0)) }

    // A call's answer carried out: its log lines said, the timer at its deadline, each command it handed out started at
    // once in order, then the core told they are (its run goes on), until one hands out none; tasks an input made ready
    // run in a task of their own (after the code that asked, as `enqueue`'s did). The first answer back.
    @discardableResult private func drive(_ answer: JSONObject) -> JSONObject {
        var next = answer
        while true {
            for line in next["log"] as? [JSONObject] ?? [] {
                guard let text = line["text"] as? String else { continue }
                if line["warn"] as? Bool == true { Diagnostics.warn(text) } else { Diagnostics.note(text) }
            }
            onCallOver?()
            arm(num(next["deadline"]))
            let starts = next["start"] as? [JSONObject] ?? []
            if starts.isEmpty {
                if next["ready"] as? Bool == true { runSoon() }
                break
            }
            replied = false
            for c in starts { start(c) }
            // (A Swift caller answered: it goes on first, as a Swift call's return did; the run after it, next turn.)
            if replied { runSoon(); break }
            if #available(macOS 26.0, *) {
                next = core.tick(0)
            } else {
                // (Before macOS 26 a task can't start at once: each start is a task, the run goes on in the next one.)
                runSoon()
                break
            }
        }
        // (Nothing under way any more: the windows closed meanwhile are let go, as the Swift flows let go of theirs.)
        if core.idle, calls.isEmpty, !seen.isEmpty { seen = seen.filter { window($0.key) != nil } }
        if let o = opened, resuming != o.id, !startupShown { opened = nil }
        if core.idle, !idleWaiters.isEmpty {
            let waiting = idleWaiters
            idleWaiters = []
            for k in waiting { k.resume() }
        }
        return answer
    }

    // The core's ready tasks run in the next turn of the main actor (once).
    private var runQueued = false
    private var replied = false
    private func runSoon() {
        guard !runQueued else { return }
        runQueued = true
        Task {
            self.runQueued = false
            self.drive(self.core.tick(0))
        }
    }

    // A command started (session/mod.rs `Command`): a copy's request, a Swift job's turn, an engine's operation.
    private func start(_ c: JSONObject) {
        guard let id = (c["id"] as? NSNumber)?.uint64Value else { return }
        switch c["op"] as? String {
        case "ask":
            let profile = c["profile"] as? String ?? "", kind = c["kind"] as? String ?? "", payload = c["payload"] as? JSONObject ?? [:]
            startNow {
                let (result, error) = await self.links.request(profile: profile, kind, payload, asked: id)
                self.drive(self.core.answer(id, ["result": result ?? NSNull(), "error": error ?? NSNull()]))
            }
        case "cancel":
            // (An ask given up, its pick overtaken: the link's cancel. Its own answer, when it comes, is let go.)
            if let ask = (c["ask"] as? NSNumber)?.uint64Value { links.cancel(profile: c["profile"] as? String ?? "", asked: ask) }
            drive(core.answer(id, [:]))
        case "run":
            let body = (c["job"] as? NSNumber).flatMap { jobs.removeValue(forKey: $0.uint64Value) }
            startNow {
                await body?()
                self.drive(self.core.answer(id, [:]))
            }
        case "engine":
            let args = c["args"] as? JSONObject ?? [:]
            guard let operation = (c["name"] as? String).flatMap(EngineOperation.init(rawValue:)) else {
                drive(core.answer(id, ["error": "not an engine operation"]))
                return
            }
            switch operation {
            case .open:
                guard let target = Self.hostTarget(args["target"]), let placement = placement(args["placement"]),
                      let wid = int(args["window"]) else {
                    drive(core.answer(id, ["failed": HostStep.margin.rawValue, "why": "the core's open wasn't one"]))
                    return
                }
                let space = (args["space"] as? NSNumber)?.uint64Value ?? 0, item = args["item"] as? String ?? ""
                let number = held(wid)?.number ?? -1, asksFirst = args["asksFirst"] as? Bool == true
                if args["parked"] as? Bool == true {
                    startNow {
                        let (host, why) = await self.engine.openBehind(target, in: placement, marginWindow: number)
                        self.drive(self.core.answer(id, host.map { ["parked": $0.raw] } ?? ["why": why]))
                    }
                    return
                }
                if args["inPlace"] as? Bool == true { engine.comesOver(target.id) }
                startNow {
                    let result = await self.engine.open(app: target, in: placement, marginWindow: number, marginSpace: space, asksFirst: asksFirst, takeOutside: args["takeOutside"] as? Bool == true, wanted: {
                        self.core.openWanted(window: wid, item: item)
                    })
                    self.drive(self.core.answer(id, Self.json(result)))
                }
            // (The keyboard to the shown app, and a visible host focused: asked by the core's presses.rs.)
            case .activateShown:
                let at = (args["at"] as? [Double]).flatMap { $0.count == 2 ? CGPoint(x: $0[0], y: $0[1]) : nil }
                startNow {
                    await self.engine.activateShown(at: at)
                    self.drive(self.core.answer(id, [:]))
                }
            case .focus:
                let host = HostID(raw: args["host"] as? String ?? "")
                let fronted = args["fronted"] as? Bool == true
                startNow {
                    let focused = await self.engine.focus(host, fronted: fronted)
                    self.drive(self.core.answer(id, ["focused": focused]))
                }
            case .parkShown:
                let why = args["why"] as? String ?? ""
                startNow {
                    await self.engine.parkShown(why: why)
                    self.drive(self.core.answer(id, [:]))
                }
            case .close:
                // (Answered once it's out of sight: what the session does next, the next item's show, never waits for the
                // rest of an app's close, which goes on in the background.)
                let host = HostID(raw: args["host"] as? String ?? "")
                startNow {
                    await self.engine.closeOutOfSight(host)
                    self.drive(self.core.answer(id, [:]))
                }
            case .show:
                let host = HostID(raw: args["host"] as? String ?? "")
                startNow {
                    let result = await self.engine.show(host)
                    self.drive(self.core.answer(id, Self.json(result)))
                }
            case .setLayout:
                guard let main = Self.hostTarget(args["main"]), let placement = placement(args["placement"]), let number = int(args["window"]) else {
                    drive(core.answer(id, ["results": []]))
                    return
                }
                let extras = (args["extras"] as? [JSONObject] ?? []).compactMap { e -> HostExtra? in
                    guard let t = Self.hostTarget(e["target"]), let role = (e["role"] as? String).flatMap(HostRole.init(rawValue:)), let r = Self.rect(e["rect"]) else { return nil }
                    return HostExtra(target: t, role: role, rect: r)
                }
                let mainRect = Self.rect(args["mainRect"]), focused = (args["focused"] as? String).map(HostID.init(raw:))
                let space = (args["space"] as? NSNumber)?.uint64Value ?? 0
                // (Still the item picked in that window: else an app of it waiting to start is never started.)
                let wanted: (@MainActor () -> Bool)? = { () -> (@MainActor () -> Bool)? in
                    guard let w = int(args["sessionWindow"]), let item = args["item"] as? String else { return nil }
                    return { self.core.openWanted(window: w, item: item) }
                }()
                startNow {
                    let results = await self.engine.setLayout(main: main, mainRect: mainRect, extras: extras, focused: focused, in: placement, marginWindow: number, marginSpace: space, wanted: wanted)
                    // (Each result as the Swift writes it too, for the layout's line.)
                    self.drive(self.core.answer(id, ["results": results.map { [$0.key.raw, Self.json($0.value), "\($0.value)"] }]))
                }
            case .releaseScreen:
                let token = int(args["token"]) ?? -1
                startNow {
                    await self.engine.releasePick(token)
                    self.drive(self.core.answer(id, [:]))
                }
            case .focusPages:
                let hosts = (args["hosts"] as? [String] ?? []).map(HostID.init(raw:))
                startNow {
                    _ = await self.engine.focusPages(hosts)
                    self.drive(self.core.answer(id, [:]))
                }
            case .pageRectChanged:
                guard let placement = placement(args["placement"]) else { drive(core.answer(id, ["placed": false])); return }
                let rects = (args["rects"] as? [[Any]]).map { Self.hostRects($0) }
                startNow {
                    let placed = if let rects { await self.engine.pageRectChanged(placement, rects: rects) } else { await self.engine.pageRectChanged(placement) }
                    self.drive(self.core.answer(id, ["placed": placed]))
                }
            case .start:
                // (The browser started behind Margin's window at its start: margin-core session/start.rs.)
                let bundle = args["bundle"] as? String ?? safariIdentifier
                startNow {
                    let (app, why) = await self.engine.startBehind(bundleId: bundle)
                    self.drive(self.core.answer(id, app != nil ? ["started": true, "pid": Int(app!.pid)] : ["started": false, "why": why]))
                }
            // (Margin's windows on Desktops of their own: margin-core session/desks.rs.)
            case .turn:
                let w = int(args["window"]).flatMap(held)
                startNow {
                    if let w { await self.engine.turn(to: w.desk, marginWindow: w.number) }
                    self.drive(self.core.answer(id, [:]))
                }
            case .leave:
                let desk = int(args["desk"])
                startNow {
                    if let desk { await self.engine.leave(desk: desk) }
                    self.drive(self.core.answer(id, [:]))
                }
            case .forget:
                let host = HostID(raw: args["host"] as? String ?? "")
                startNow {
                    await self.engine.forget(host)
                    self.drive(self.core.answer(id, [:]))
                }
            // (None of these on the Mac: the session goes on without each. A minimized window is brought back by the open that
            // follows its card's click: HostEngine.swift.)
            case .prepare, .restore, .rename, .ownWindow:
                drive(core.answer(id, ["error": "not an engine operation"]))
            }
        case "waker":
            let args = c["args"] as? JSONObject ?? [:], profile = args["profile"] as? String ?? ""
            switch c["name"] as? String {
            case "ensureLinked" where (args["browser"] as? String).map { HostTarget.itemBrowser($0) != nil } == true:
                // (Chrome's or Edge's copy: its browser started if it isn't running, its copy waited for.)
                let browser = args["browser"] as? String ?? ""
                startNow {
                    let answer = await self.browserLinked(browser, profile: profile)
                    self.drive(self.core.answer(id, answer))
                }
            case "ensureLinked":
                // (The launch's preparation: woken only while it can still happen, the core's `prepare_wanted`.)
                let prepare = args["prepare"] as? Bool == true
                startNow {
                    let linked = await self.waker.linked(profile, wakeIf: prepare ? { self.core.prepareWanted } : nil)
                    self.drive(self.core.answer(id, ["linked": linked]))
                }
            // (A private window's browser, one that needs no copy of Margin: what its files say of Margin in it.)
            case "setUp":
                let browser = args["browser"] as? String ?? ""
                startNow {
                    let bundle = HostTarget.itemBrowser(browser)?.bundle
                    let said = bundle.map { self.engine.launchedPid(bundleId: $0) == nil } == true ? await self.browserFiles(browser)?.extensionState : nil
                    self.drive(self.core.answer(id, said.map { ["why": $0] } ?? [:]))
                }
            // (Whether Margin is let into a browser's private windows, as its copies say it now: Settings has a line about it.)
            case "privateAccess":
                if let browser = args["browser"] as? String, let allowed = args["allowed"] as? Bool { onPrivateAccess?(browser, allowed) }
                drive(core.answer(id, [:]))
            case "privateOutside":
                let browser = args["browser"] as? String ?? ""
                startNow {
                    let said = await self.onPrivateOutside?(browser) ?? .unread
                    self.drive(self.core.answer(id, said == .ready ? ["made": true] : ["why": said == .off ? "off" : "failed"]))
                }
            case "closeWoken":
                let except = int(args["except"]), why = args["why"] as? String ?? ""
                startNow {
                    await self.waker.closeWoken(profile, except: except, why: why)
                    self.drive(self.core.answer(id, [:]))
                }
            default:
                drive(core.answer(id, ["error": "not the waker's"]))
            }
        case "done":
            if let then = (c["then"] as? NSNumber).flatMap({ thens.removeValue(forKey: $0.uint64Value) }) { then() }
            drive(core.answer(id, [:]))
        case "reply":
            if let to = (c["to"] as? NSNumber)?.uint64Value, let k = calls.removeValue(forKey: to) {
                replied = true
                k.resume(returning: c["value"] is NSNull ? nil : c["value"])
            }
            drive(core.answer(id, [:]))
        default:
            drive(core.answer(id, ["error": "not a command"]))
        }
    }

    // An operation started at once: its synchronous part now, as `await` ran it (macOS 26 and later; before, a task).
    private func startNow(_ op: @escaping () async -> Void) {
        if #available(macOS 26.0, *) { Task.immediate { await op() } } else { Task { await op() } }
    }

    // The one timer, at the core's earliest deadline: slept with `sleep` (a test's own), then that deadline ticked.
    private var timerAt: Double?
    private var timerGen = 0
    private var timer: Task<Void, Never>?
    private func arm(_ at: Double?) {
        guard at != timerAt else { return }
        timer?.cancel()
        timer = nil
        timerAt = at
        // (A timer let go, its deadline dropped, never ticks: a cancelled sleep ends early, and its tick would move the
        // core's time to a deadline still ahead.)
        timerGen += 1
        guard let at else { return }
        let gen = timerGen
        timer = Task { [weak self] in
            guard let self else { return }
            await self.sleep(max(0, at - self.now()))
            guard self.timerGen == gen else { return }
            self.timer = nil
            self.timerAt = nil
            self.drive(self.core.tick(max(self.now(), at)))
        }
    }

    // The core's rare ports (session/mod.rs `Ports`), as JSON, answered during its call: the ones margin-ffi has no typed
    // kind for (every other one is `typedPort`'s: SessionCore always gives the typed call, so the core never asks them
    // here). Margin's windows' facts and acts, the engine's minimums and the drag, the Swift step, the settings, the OS's.
    func port(_ ask: JSONObject) -> JSONObject {
        switch ask["port"] as? String {
        case "windowFullScreenState": return ["state": held(int(ask["window"]))?.fullScreenState ?? ""]
        case "windowWhyNot": return ["why": held(int(ask["window"]))?.pageAreaWhyNot ?? ""]
        case "paneLayout":
            guard let pl = held(int(ask["window"]))?.paneLayout else { return [:] }
            return ["split": pl.split, "panes": pl.panes.map { [$0.item] + Self.json($0.rect) }]
        case "remeasure": held(int(ask["window"]))?.remeasure(); return [:]
        case "toFullScreen": held(int(ask["window"]))?.toFullScreen(); return [:]
        case "setHosted": held(int(ask["window"]))?.setHosted(int(ask["number"])); return [:]
        case "setPaneMinimums": held(int(ask["window"]))?.setPaneMinimums(Self.sizes(ask["minimums"])); return [:]
        case "setPaneFloors": held(int(ask["window"]))?.setPaneFloors(Self.sizes(ask["minimums"])); return [:]
        case "setPanesUnopened": held(int(ask["window"]))?.setPanesUnopened((ask["items"] as? [Any] ?? []).compactMap { $0 as? String }, whys: ask["whys"] as? [String: String] ?? [:]); return [:]
        case "setPanesCover": held(int(ask["window"]))?.setPanesCover(Self.paneWindows(ask["panes"] as? String ?? "[]", engine)); return [:]
        case "followsPage": held(int(ask["window"]))?.followsPage(ask["on"] as? Bool == true); return [:]
        case "hostedMoved": held(int(ask["window"]))?.hostedMoved(); return [:]
        case "minimum": return engine.minimum(of: HostID(raw: ask["host"] as? String ?? "")).map { ["size": [Double($0.width), Double($0.height)]] } ?? [:]
        case "floor": return engine.floor(of: HostID(raw: ask["host"] as? String ?? "")).map { ["size": [Double($0.width), Double($0.height)]] } ?? [:]
        case "dragging": return ["follows": engine.dragging(ask["on"] as? Bool == true)]
        case "shownFillsPage": return ["fills": engine.shownFillsPage]
        case "liveFollowers": let n = engine.liveFollowers(); return ["follow": n.follow, "visible": n.visible]
        case "setCopySlow": held(int(ask["window"]))?.setCopySlow(ask["on"] as? Bool == true); return [:]
        case "settings": return ["settings": uiSettings() ?? NSNull()]
        case "linkSlow": return links.slow(of: ask["profile"] as? String ?? "").map { ["secs": $0] } ?? [:]
        case "browserProfiles": return ["profiles": links.browserProfiles(ask["browser"] as? String ?? "")]
        case "browserProfile": return firstProfile(ask["browser"] as? String ?? "").map { ["profile": $0] } ?? [:]
        case "idna": return ["ok": (ask["host"] as? String).map(SessionRules.idna) ?? false]
        case "urlHost": return (ask["url"] as? String).flatMap { URL(string: $0)?.host }.map { ["host": $0] } ?? [:]
        // (A pick that changes the page area's layout, margin-core session/screen.rs: the screen held until its show is over.)
        case "holdScreen": return engine.holdPick().map { ["token": $0] } ?? [:]
        // (A Safari window found again by its place, margin-core session/relearn.rs.)
        case "safariWindowAt": return engine.copyWindowByPlace(HostID(raw: ask["host"] as? String ?? ""), profile: ask["profile"] as? String ?? "").map { ["id": $0] } ?? [:]
        // (Whether the Safari running is the person's own, margin-core session/outside.rs: as the engine reads it.)
        case "safariRun": return engine.safariRun().map { ["pid": Int($0.pid), "hosting": $0.hosting, "hosted": $0.hosted] } ?? [:]
        default: return [:]
        }
    }

    // The typed ports (margin-ffi session.rs `PortKind`): a number back (`SessionCore.none`:
    // none), texts and lists given back through `out` during the call.
    func typedPort(_ kind: UInt32, _ a: MarginPortArgs, _ out: OpaquePointer?) -> Int64 {
        let none = SessionCore.none
        let text = { SessionCore.text(a.a) }
        let w = a.has_window ? Int(a.window) : nil
        switch SessionCore.PortKind(rawValue: kind) {
        case .window?:
            guard let win = window(w) else { return none }
            if seen[win.id] !== win { seen[win.id] = win }
            return Int64(win.id)
        case .windowIds?: for id in windowIds() { SessionCore.give(id, out) }
        case .engineShown?: if let h = engine.shown { SessionCore.give(h.raw, out) }
        case .isHosted?: return engine.isHosted(HostID(raw: text() ?? "")) ? 1 : 0
        case .safariProfiles?: for p in links.safariProfiles() { SessionCore.give(p, out) }
        case .linkEpoch?: if let e = links.linkEpoch(of: text() ?? "") { SessionCore.give(e, out) }
        case .appName?: if let n = appName(text() ?? "") { SessionCore.give(n, out) }
        case .appRuns?: return engine.appRuns(bundleId: text() ?? "").map { $0 ? 1 : 0 } ?? none
        case .showsAlone?: return engine.showsAlone(HostID(raw: text() ?? "")) ? 1 : 0
        case .stopHidingWoken?: engine.stopHidingWoken(bundleId: text() ?? safariIdentifier)
        case .windowIdsOf?: for id in links.windowIds(of: text() ?? "") { SessionCore.give(id, out) }
        case .setShowing?: held(w)?.setShowing(text(), app: SessionCore.text(a.b), pace: a.flag ? .slow : SessionCore.text(a.c) == "quick" ? .quick : .usual)
        case .setMarginPage?: held(w)?.setMarginPage(text())
        case .push?: if let json = text() { held(w)?.push(json) }
        case .changed?: onChange?()
        case .wokenByMenu?: return wokenByMenu[text() ?? ""] != nil ? 1 : 0
        case .unopenable?: return unopenable.contains(text() ?? "") ? 1 : 0
        case .log?: if let t = text() { if a.flag { Diagnostics.warn(t) } else { Diagnostics.note(t) } }
        case .wall?: return SessionCore.bits(Date().timeIntervalSince1970)
        case .cardRect?: return SessionCore.give(held(w)?.cardRect, out)
        case .hostedPage?: return SessionCore.give(held(w)?.hostedPlacement?.page, out)
        // (Margin's window made ready to host: a show's.)
        case .windowNumber?: return held(w).map { Int64($0.number) } ?? none
        case .windowFullScreen?: return held(w)?.isFullScreen == true ? 1 : 0
        case .windowLayoutMode?: if let m = held(w)?.layoutMode { SessionCore.give(m, out) }
        case .hostedPlacement?:
            guard let p = held(w)?.hostedPlacement else { return none }
            for r in [p.page, p.area, p.display] { for v in Self.json(r) { margin_port_out_float(out, v) } }
            return Int64(keep(p))
        case .setHosting?: held(w)?.setHosting(a.flag)
        case .fullScreenSpace?:
            return w.flatMap { engine.hostingSpace(ofWindow: $0, allowDesktop: options.hostsWindowed) }.map { Int64(bitPattern: $0) } ?? none
        case .knownAppMinimums?:
            for (bundle, m) in engine.knownAppMinimums {
                SessionCore.give(bundle, out)
                margin_port_out_float(out, Double(m.width))
                margin_port_out_float(out, Double(m.height))
            }
        case .setAppMinimums?:
            // (The names one a line, their sizes' numbers after, as the core writes them.)
            let names = (text() ?? "").split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
            let sizes = (SessionCore.text(a.b) ?? "").split(separator: " ").compactMap { Double($0) }
            var m: [String: CGSize] = [:]
            if text()?.isEmpty == false, sizes.count == names.count * 2 {
                for (i, n) in names.enumerated() { m[n] = CGSize(width: sizes[2 * i], height: sizes[2 * i + 1]) }
            }
            held(w)?.setAppMinimums(m)
        case .setLoading?: held(w)?.setLoading(text(), app: SessionCore.text(a.b))
        case .setPaneLoading?: held(w)?.setPaneLoading(text(), label: SessionCore.text(a.b), app: SessionCore.text(a.c))
        case .setLoadingTabs?: held(w)?.setLoadingTabs((text() ?? "").split(separator: ",").compactMap { Int($0) })
        case .setElsewhere?: held(w)?.setElsewhere(text(), app: SessionCore.text(a.b), picture: SessionCore.text(a.c))
        case .setMinimized?: held(w)?.setMinimized(text(), app: SessionCore.text(a.b), restorable: a.flag)
        case .setOutside?: held(w)?.setOutside(text(), app: SessionCore.text(a.b), why: SessionCore.text(a.c))
        case .setFailed?:
            let label = text(), app = SessionCore.text(a.b), why = SessionCore.text(a.c)
            held(w)?.setFailed(label, app: app, why: why)
            if let w { onFailedCard?(w, label == nil ? nil : why, app) }
        case .leaveWindow?: held(w)?.leave(text(), app: SessionCore.text(a.b))
        case .frontWindow?: held(w)?.bringToFront()
        case .setStartupStuck?: held(w)?.setStartupStuck(text())
        case .clearCover?: held(w)?.cover(nil)
        case .hasHostedPlacement?: return held(w)?.hostedPlacement != nil ? 1 : 0
        case .hasIdlePlacement?: return held(w)?.idlePlacement != nil ? 1 : 0
        case .preparesOutOfSight?: return 0 // (nothing is made ready out of sight on macOS 27: the core's prepare never asked)
        case .marginActive?: return marginActive() ? 1 : 0
        case .activateMargin?: activateMargin()
        case .engineShows?: return engine.shown != nil ? 1 : 0
        case .desk?: return Int64(held(w)?.desk ?? 0)
        case .comesAlong?: return engine.comesAlong(HostID(raw: text() ?? ""), to: held(w)?.desk ?? 0) ? 1 : 0
        case nil: Diagnostics.warn("hosted: the core asked for port \(kind), which isn't one")
        }
        return 0
    }

    // A Margin window the core named, as its flow had it: one closed since is still the one told (Swift's flows held
    // the window they were for), until nothing is under way (`drive`).
    private var seen: [Int: HostedWindow] = [:]
    private func held(_ id: Int?) -> HostedWindow? {
        guard let id else { return nil }
        return window(id) ?? seen[id] ?? (opened?.id == id ? opened : nil)
    }

    // A flow of the core's called from Swift (session/hosting.rs `call_flow`): run now, as the Swift call ran its first
    // part at once, its answer (the core's `Reply`) given back here.
    private var calls: [UInt64: CheckedContinuation<Any?, Never>] = [:]
    private var nextCall: UInt64 = 0
    private func call(_ flow: String, _ args: JSONObject) async -> Any? {
        nextCall += 1
        let id = nextCall
        return await withCheckedContinuation { k in
            calls[id] = k
            drive(core.input(["type": "call", "id": id, "flow": flow, "args": args]))
        }
    }

    // The placements Margin's windows gave the core, by the token it passes back with them to the engine's operations
    // (the engine given the window's own value, not one made again of JSON numbers): the last 16 kept.
    private var placements: [(token: Int, placement: HostPlacement)] = []
    private var nextPlacement = 0
    private func keep(_ p: HostPlacement) -> Int {
        nextPlacement += 1
        placements.append((nextPlacement, p))
        if placements.count > 16 { placements.removeFirst() }
        return nextPlacement
    }
    // A placement as the core's commands carry it: its token's, else its numbers.
    private func placement(_ v: Any?) -> HostPlacement? {
        guard let o = v as? JSONObject else { return nil }
        if let t = int(o["token"]), let p = placements.last(where: { $0.token == t })?.placement { return p }
        guard let page = Self.rect(o["page"]), let area = Self.rect(o["area"]) else { return nil }
        return HostPlacement(page: page, area: area, display: Self.rect(o["display"]) ?? .zero)
    }
    // A split's panes cover (the session's list) with each pane that stays given its host's window now (`window`), its
    // page core keeping that window seen in that pane while the rest come (page/cover.rs). A list that isn't one, or a
    // pane whose host has no window: as it was.
    static func paneWindows(_ json: String, _ engine: HostedEngine) -> String {
        guard let data = json.data(using: .utf8), var list = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { return json }
        var named = false
        for i in list.indices {
            guard let host = list[i]["host"] as? String, let n = engine.window(of: HostID(raw: host)), n > 0 else { continue }
            list[i]["window"] = n
            named = true
        }
        guard named, let out = try? JSONSerialization.data(withJSONObject: list), let text = String(data: out, encoding: .utf8) else { return json }
        return text
    }

    private static func sizes(_ v: Any?) -> [String: CGSize] {
        var out: [String: CGSize] = [:]
        for r in v as? [[Any]] ?? [] where r.count == 3 {
            if let k = r[0] as? String, let w = num(r[1]), let h = num(r[2]) { out[k] = CGSize(width: w, height: h) }
        }
        return out
    }
    private static func hostRects(_ rows: [[Any]]) -> [HostID: CGRect] {
        var out: [HostID: CGRect] = [:]
        for r in rows where r.count == 5 {
            if let h = r[0] as? String, let rect = Self.rect(Array(r[1...])) { out[HostID(raw: h)] = rect }
        }
        return out
    }

    // A host target and an engine's result as the core's commands carry them.
    private static func hostTarget(_ v: Any?) -> HostTarget? {
        guard let o = v as? JSONObject else { return nil }
        switch o["kind"] as? String {
        case "app": return (o["bundle"] as? String).map { .app($0) }
        case "safari": return (o["role"] as? String).flatMap(SafariRole.init(name:)).map { .safariWindow(o["profile"] as? String, $0) }
        // (Chrome's or Edge's: its item's own window, `chrome:<profile>@<item>`; none: the profile's in its role, the card's.)
        case let b? where HostTarget.itemBrowser(b) != nil:
            guard let p = o["profile"] as? String, !p.isEmpty else { return nil }
            return .browserWindow(b, p, o["item"] as? String, (o["role"] as? String).flatMap(SafariRole.init(name:)) ?? .main)
        case "private": return (o["browser"] as? String).flatMap { b in int(o["number"]).map { .privateWindow(b, $0) } }
        default: return nil
        }
    }
    private static func rect(_ v: Any?) -> CGRect? {
        guard let r = v as? [Any], r.count == 4, let x = num(r[0]), let y = num(r[1]), let w = num(r[2]), let h = num(r[3]) else { return nil }
        return CGRect(x: x, y: y, width: w, height: h)
    }
    // A rect as it is (never standardized: the core compares as CGRect does), as the core's rows and commands carry it.
    nonisolated static func json(_ c: CGRect) -> [Double] { [Double(c.origin.x), Double(c.origin.y), Double(c.size.width), Double(c.size.height)] }
    private static func json(_ r: HostResult) -> JSONObject {
        switch r {
        case .shown(let id, let placed): return ["shown": id.raw, "placed": placed]
        case .failed(let step, let why): return ["failed": step.rawValue, "why": why]
        }
    }

    // ---- one at a time ----

    // A Swift job in the session's queue (the core's: one queue for its flows and these), started when its turn comes.
    func enqueue(_ body: @escaping () async -> Void) {
        nextJob += 1
        jobs[nextJob] = body
        drive(core.input(["type": "enqueue", "job": nextJob]))
    }
    private var jobs: [UInt64: () async -> Void] = [:]
    private var nextJob: UInt64 = 0

    // Everything asked so far, done (the tests wait for it).
    func idle() async {
        while !core.idle { await withCheckedContinuation { idleWaiters.append($0) } }
    }
    private var idleWaiters: [CheckedContinuation<Void, Never>] = []

    // A line of what was done: the core's log (the last 200 kept, `done`).
    func note(_ line: String) { drive(core.input(["type": "note", "line": line])) }

    // A page's click for a preview (the copy's `peekOpen { id, url, source, tabId, notAfter }`, HostedPeek.swift):
    // answered at once (`peekAnswer`). Typed: the push's id, address and time as the core reads them, nothing in JSON.
    func peekOpen(profile: String, windowId: Int?, msg: JSONObject) {
        drive(core.peekOpen(profile: profile, window: windowId, id: msg["id"] as? String, url: msg["url"] as? String, notAfter: num(msg["notAfter"]) ?? 0))
    }

    // The preview card's and Quick Tab's word to the core (core/session/card.rs `peek_input`): its reply, if it has one.
    @discardableResult func peek(_ kind: String, _ args: JSONObject = [:]) -> Any? {
        var input = args
        input["type"] = "peek"
        input["kind"] = kind
        return drive(core.input(input))["reply"]
    }

    // ---- the library's requests ----

    // A library request given to the session as an input (`library`: handled as the sink's are), for one the rules
    // don't make (the tests' odd shapes); the library's own reach the session inside its perform.
    func request(_ body: JSONObject) {
        guard JSONSerialization.isValidJSONObject(body) else { return Diagnostics.warn("hosted: a library request that isn't JSON") }
        drive(core.input(["type": "library", "request": body]))
    }

    // A library edit Swift made itself (a UI request, the first run's space, a test): its requests reached the core's
    // session inside it (the item in front at once, its handling queued: core/session/requests.rs); what they left
    // answered now (their lines, what they made ready run in the next turn), as their input did for the delegate.
    func edited() {
        drive(core.input(["type": "edited"]))
    }

    // A show overtaken before it started by a newer one for its window (fast clicks): skipped (the core's).
    private func overtaken(_ item: String, windowId: Int?) -> Bool {
        (drive(core.input(["type": "overtaken", "item": item, "window": windowId ?? NSNull()]))["reply"] as? Bool) == true
    }

    // ---- showing ----

    // An item in a Margin window's page area (nil: the front window): its app or its Safari profile's window shown,
    // and for a web item its tab in front there (the core's, core/session/requests.rs).
    func show(_ item: String, url: String?, target: ItemTarget?, windowId: Int?) async {
        _ = await call("show", ["item": item, "url": url ?? NSNull(), "target": target?.json ?? NSNull(), "window": windowId ?? NSNull()])
    }

    // The next/previous-tab key pressed in Margin's window `windowId` (each press and repeat; the shell's runHosted).
    func cycled(windowId: Int) { drive(core.input(["type": "cycled", "window": windowId])) }

    // A key of Margin's while hosting, and a hosted app's own window key: what each does is the core's
    // (core/session/app_keys.rs), answered for the shell to carry out.
    func runKey(_ name: String, isRepeat: Bool) -> JSONObject {
        drive(core.input(["type": "runKey", "name": name, "repeat": isRepeat]))["reply"] as? JSONObject ?? [:]
    }
    // The Margin window Margin's keys go to (the one hosting, else the one in front): the core's.
    func keysWindow() -> Int? {
        int((drive(core.input(["type": "notice", "kind": "keys"]))["reply"] as? JSONObject)?["window"])
    }
    func appKey(_ key: Int, at: JSONObject) -> JSONObject {
        drive(core.input(["type": "appKey", "key": key, "at": at]))["reply"] as? JSONObject ?? [:]
    }

    // ---- several visible items (docs/PEEK-SPLIT.md §1) ----

    // A whole layout of a Margin window's page area at once: `main` (at the page area, or `mainRect`: a split's pane),
    // each of `extras` at its rect in its role (back to front), `focused` with the keys (nil: main). The API the preview card,
    // Quick Tab and split view call (§2-§4); not wired to the UI yet. A web item's window is its profile's in its role: the
    // layout's first web item of a profile uses its main window, a card its card window, the other panes `#pane1`…`#pane3`
    // (asked of its copy by the engine, `requestSafariWindow(role:)`); its tab shown there by the copy's `hostShow`,
    // which moves it from another of the profile's windows. In the session's queue, after what was asked before it.
    func setLayout(window windowId: Int?, main: String, mainRect: CGRect? = nil, extras: [HostedLayout.Extra], focused: String? = nil) async {
        await withCheckedContinuation { (k: CheckedContinuation<Void, Never>) in
            enqueue { await self.applyLayout(windowId, main: main, mainRect: mainRect, extras: extras, focused: focused); k.resume() }
        }
    }

    // A whole layout of a Margin window's page area (`main` at the page area or `mainRect`, `extras` at theirs, `focused`
    // with the keys, a split's panes at its page's `<m-pane>`s): the core's (core/session/layouts.rs), run now as the
    // Swift call ran its first part at once. `setLayout` calls it (the tests' API).
    func applyLayout(_ windowId: Int?, main: String, mainRect: CGRect?, extras: [HostedLayout.Extra], focused: String?, split: (id: String, items: [String])? = nil) async {
        func r(_ c: CGRect) -> [Any] { [Double(c.origin.x), Double(c.origin.y), Double(c.size.width), Double(c.size.height)] }
        let args: JSONObject = [
            "window": windowId ?? NSNull(), "main": main, "mainRect": mainRect.map(r) ?? NSNull(),
            "extras": extras.map { [$0.item, $0.role.rawValue] + r($0.rect) }, "focused": focused ?? NSNull(),
            "split": split.map { ["id": $0.id, "items": $0.items] as JSONObject } ?? NSNull(),
        ]
        _ = await call("applyLayout", args)
    }

    // An app's known minimum changed (HostEngine `onAppMinimums`): every app's told to the Margin window hosting (the
    // core's).
    func appMinimumsChanged() { drive(core.input(["type": "appMinimumsChanged"])) }

    // A pane's least size, 220×220 (the core's session/layout.rs `PANE_LEAST`). A pane's window may be wider:
    // it's shown cut (docs/PEEK-SPLIT.md §4b).
    nonisolated static let paneLeast: CGSize = {
        let n = (SessionRules.constants["paneLeast"] as? [NSNumber])?.map(\.doubleValue) ?? []
        return n.count == 2 ? CGSize(width: n[0], height: n[1]) : .zero
    }()

    // A host gone, or parked with nothing in its place: out of every layout (the core's).
    private func forgetInLayouts(_ id: HostID) { drive(core.input(["type": "forgetInLayouts", "host": id.raw])) }

    // A Margin window the core is to tell (its id), held as the Swift flows held theirs until nothing is under way.
    private func hold(_ w: HostedWindow) { if seen[w.id] !== w { seen[w.id] = w } }

    // Margin's window about to leave full screen while hosting (macOS's green button, Mission Control: Margin itself
    // never asks): the one shown parked at once, while it's still in Margin's Space. Not queued behind the session's own
    // work: the engine takes it next.
    func leavingFullScreen(_ w: HostedWindow) {
        // (What a window losing its page area means is the core's: core/session/events.rs.)
        drive(core.input(["type": "pageAreaLeaving", "window": w.id]))
    }

    // Margin's window left full screen while hosting: the one shown parked, nothing shown in it; it goes back into full
    // screen by itself (always full screen), and the item shown is hosted again then (the core's).
    func leftFullScreen(_ w: HostedWindow) {
        hold(w)
        drive(core.input(["type": "pageAreaGone", "window": w.id]))
    }

    // Margin's window in full screen again (after macOS took it out): the item it showed hosted again (the core's).
    func enteredFullScreen(_ w: HostedWindow) { pageAreaBack(w) }

    func pageAreaBack(_ w: HostedWindow) {
        hold(w)
        drive(core.input(["type": "pageAreaBack", "window": w.id]))
    }

    // The engine's slow step for a host started (its first open, its placing again: nil when it's over): the hosting
    // window's page card is opaque, with the theme's loader and the app's name; a split's pane's own loader; the bar
    // (the core's, core/session/loading.rs).
    func loading(_ id: HostID?) { drive(core.loading(id?.raw)) }

    // A Safari profile's copy's `loading` push (background/page-loads.ts: its tabs loading in one of its windows), as
    // the tests give it: the core's, as the copy's push comes (`copyMessage`).
    func copyLoading(profile: String, windowId: Int?, tabIds: [Int]) {
        guard let json = jsonString(["type": "loading", "tabIds": tabIds]) else { return }
        copyMessage(browser: "safari", profile: profile, windowId: windowId, text: json)
    }

    // A push of a Safari profile's copy for its UI (UIPush.swift's types), as the tests give it: the core's, as the
    // copy's push comes (`copyMessage`); any other type isn't the page's.
    func copyPush(profile: String, windowId: Int?, msg: JSONObject) {
        guard let type = msg["type"] as? String, UIPush.forwarded.contains(type), let json = jsonString(SessionRules.json(msg)) else { return }
        copyMessage(browser: "safari", profile: profile, windowId: windowId, text: json)
    }

    // A copy's push as it came (its message's JSON text, never a dictionary: Shell.linkReceived): the core's
    // (core/session/route.rs): the loading bar's, the UI's to the Margin window it belongs in (the mini player's
    // window, the standing push taken back), its tabs named by the UI's numbers, and the preview card's (card.rs: a
    // page's click answered at once, the copy giving up on one, the card's page, Esc and ⌘↩ in it).
    func copyMessage(browser: String, profile: String, windowId: Int?, text: String) {
        var text = text
        drive(text.withUTF8 { core.copyMessage(browser: browser, profile: profile, window: windowId, $0) })
    }

    // The items loading now, by the UI's numbers, told to the hosting Margin window when they change (the core's).
    private func refreshLoading() { drive(core.refreshLoading()) }

    // The Margin window an engine notice of `kind` goes to (none: dropped): the core's (core/session/events.rs `notice`).
    private func noticeWindow(_ kind: String) -> HostedWindow? {
        let r = drive(core.input(["type": "notice", "kind": kind]))["reply"] as? JSONObject
        return int(r?["window"]).flatMap { window($0) }
    }

    // A first open's cover on the screen before the window shown before leaves (HostEngine `coverDrawn`).
    func coverDrawn() async {
        guard let w = noticeWindow("coverDrawn") else { return }
        await w.coverOnScreen()
    }

    // The engine's host shown (its window), or none: the hosting Margin window is in front of it, its page area the hole.
    func hosted(_ number: Int?) {
        guard let w = noticeWindow("hosted") else { return }
        w.setHosted(number)
    }

    // A hosted window its row's close took out of sight (HostEngine `hostedClosed`): told to the Margin window hosting.
    func hostedClosed(_ number: Int) {
        guard let w = noticeWindow("hosted") else { return }
        w.closeHole(of: number)
    }

    // What a switch's freeze waits for before it's let go (HostEngine `layoutDrawn`): the Margin window hosting's last push
    // that changes its page area, until its page says it drew it; nil: nothing to wait for there.
    func layoutDrawn() -> (mark: Int, drawn: () -> Bool)? {
        guard let w = noticeWindow("drawn"), let mark = w.layoutMark() else { return nil }
        return (mark, { [weak w] in w?.drawnThrough(mark) ?? true })
    }

    // Every visible host's window (HostEngine `hostedWindows`), while more than one is: told to the Margin window hosting.
    func hostedWindows(_ list: [HostShownWindow]) {
        guard let w = noticeWindow("hostedWindows") else { return }
        w.setVisibleHosts(list)
    }

    // Another app's normal window on screen in Margin's Space that came while nothing was being opened (HostEngine
    // `others`: a hosted app's Settings, a second document), or none any more: the Margin window there lets it in front.
    func others(_ number: Int?) {
        guard let w = noticeWindow("others") else { return }
        w.yield(to: number)
    }

    // A field of Margin's (the palette) let go of the keys with a host shown: that app has them again.
    func fieldClosed(_ w: HostedWindow) {
        hold(w)
        drive(core.input(["type": "fieldClosed", "window": w.id]))
    }

    // A press in a Margin window's page area while a host is shown there, and the visible host under it (the engine's
    // read): what it does is the core's (core/session/presses.rs).
    func pagePressed(_ w: HostedWindow, at point: CGPoint? = nil) {
        hold(w)
        let under = point.flatMap { engine.visibleHost(at: $0) }
        let at: Any = point.map { [Double($0.x), Double($0.y)] } ?? NSNull()
        drive(core.input(["type": "pagePressed", "window": w.id, "at": at, "under": under?.raw ?? NSNull()]))
    }

    // A card open in Margin's window `w`: a press on the page area around its content: the core's (presses.rs).
    func caughtPress(_ w: HostedWindow, at point: CGPoint) {
        hold(w)
        drive(core.input(["type": "caughtPress", "window": w.id]))
    }

    // A visible host pressed in Margin's window `w`: focused, its item the window's shown: the core's (presses.rs).
    // `fronted`: its window has the keys already (the pane click tap's press).
    func pressedHost(_ id: HostID, in w: HostedWindow, fronted: Bool = false) {
        hold(w)
        drive(core.input(["type": "pressedHost", "window": w.id, "host": id.raw, "fronted": fronted]))
    }

    // The pane click tap's word on a press in a pane without the keys (PaneClickTap.swift), one line each: its window made
    // key for it and the press let go to it (focused here as a press is, its item the window's shown, nothing fronted
    // again: the monitor's own press leaves it), or let go as before (not key in time, or another window over the pane
    // there: the monitor's press focuses it the usual way).
    func paneClicked(_ w: HostedWindow, _ r: PaneClickResult) {
        let id = engine.target(ofWindow: r.window)?.id
        let who = id.map { "host: \($0)" } ?? "host: window \(r.window)"
        let had = engine.shown.map { " while \($0) had the keys" } ?? ""
        if r.hover {
            guard case .delivered(let already) = r.outcome else { return Diagnostics.note("\(who): the pointer in its pane\(had): its window \(r.window) not key within \(r.ms) ms") }
            Diagnostics.note("\(who): the pointer in its pane\(had): its window \(r.window) key \(already ? "already" : "in \(r.ms) ms")")
            if let id, w.id == hostingWindow { pressedHost(id, in: w, fronted: true) }
            return
        }
        switch r.outcome {
        case .delivered(let already):
            Diagnostics.note(already ? "\(who): a click in its pane\(had): its window \(r.window) key already (\(r.ms) ms; Margin's word behind): the click delivered"
                                     : "\(who): a click in its pane\(had): its window \(r.window) key in \(r.ms) ms (\(r.crossApp ? "its app made the front app" : "in its own app")): the click delivered")
            if let id, w.id == hostingWindow { pressedHost(id, in: w, fronted: true) }
        case .notKey:
            Diagnostics.note("\(who): a click in its pane\(had): its window \(r.window) not key within \(r.ms) ms: the click let go as before (it only focuses; the pane focused the usual way)")
        case .covered(let c):
            Diagnostics.note("\(who): a click in its pane over another window there (window \(c.window), pid \(c.pid), layer \(c.layer)): let go as before")
        }
    }

    // ---- at launch: the item the window showed last ----

    // Asked for on 2026-11-17: "open Margin and that's it, show a loader until the data is shown". As a browser
    // reopens its last tab: the first Margin window opened in a run shows the item selected in its space when Margin
    // last quit, behind the loader from its first frame; the start screen first while the default browser gets ready.
    // The core's (core/session/start.rs `resume_last`); `defaults write com.unibox.margin MarginResumeLast -bool NO`:
    // never (the launcher at every launch).
    func resumeLast(_ w: HostedWindow) {
        if opened == nil { opened = w } // (as given: held while the core resumes it or its start screen is up)
        // (⌘N's: the space of the window it came from, the core's window_space.rs.)
        var input: JSONObject = ["type": "windowOpened", "window": w.id]
        if let from = w.openedFrom { input["from"] = from }
        if let was = w.wasOn { (input["space"], input["more"]) = (was.space, was.more) }
        if w.isPrivate { input["private"] = true }
        drive(core.input(input))
    }

    // ---- a private window (margin-core session/private_window.rs) ----

    func isPrivate(_ window: Int) -> Bool { core.privateWindow(window) }
    // Whether its page may ask `name`. (One the core doesn't know as private: nothing.)
    func mayPrivately(_ window: Int, _ name: String) -> Bool { core.privateWindow(window) && core.may(window: window, name) }
    // Its pages, as its own page lists them, the one in front last.
    func privateRows(_ window: Int) -> [JSONObject] {
        guard isPrivate(window), let state = (try? JSONSerialization.jsonObject(with: Data(stateText(window: window).utf8))) as? JSONObject else { return [] }
        let rows = state["private"] as? [JSONObject] ?? []
        return rows.filter { $0["active"] as? Bool != true } + rows.filter { $0["active"] as? Bool == true }
    }
    func privatePages(_ window: Int) -> [String] { privateRows(window).compactMap { $0["id"] as? String } }
    // It closes: each of its pages first, by its own window's close (`private.close`). One that asks something stays: in front
    // for its answer, `then(false)`. False: it has none open.
    func closesPages(_ w: HostedWindow, then: @escaping (Bool) -> Void) -> Bool {
        let window = w.id, pages = privatePages(window)
        guard !pages.isEmpty else { return false }
        Task {
            for page in pages { _ = uiRequest("private.close", ["id": page, "windowId": window]) }
            // (One after another: each that goes gives the next its time.)
            var left = pages.count
            while left > 0, await wait(options.privateCloseWait, { self.privatePages(window).count < left }) { left = privatePages(window).count }
            if let asks = privatePages(window).last {
                Diagnostics.note("host: \(asks): still there as its window closes: shown")
                _ = uiRequest("private.show", ["id": asks, "windowId": window])
                return then(false)
            }
            then(true)
        }
        return true
    }

    // The Margin window whose last item is being shown at launch (it keeps hosting meanwhile): the core's.
    var resuming: Int? { field(.resuming) { $0.first?.i0 } }
    // The window given to `resumeLast`, held as the Swift flow held it (`held`), let go once it's no longer resumed.
    private var opened: HostedWindow?

    // ---- an item in another Margin window (2026-11-18) ----

    // One Margin window hosts at a time. Another one's item stays on it as a card, faded; the window brought in front
    // takes the item back (the core's, core/session/elsewhere.rs). Each window's item, by window.
    var elsewhere: [Int: String] { field(.elsewhere) { Self.intText($0) } }
    // A Margin window brought in front: its item from another window shown here again.
    func focused(_ windowId: Int) { drive(core.input(["type": "windowFocused", "window": windowId])) }
    // A Margin window closing while it hosts (its close button): what it shows parked first, then `done` (it closes).
    func windowClosing(_ w: HostedWindow, then done: @escaping () -> Void) {
        nextThen += 1
        let then = nextThen
        thens[then] = done
        guard drive(core.input(["type": "windowClosing", "window": w.id, "then": then]))["reply"] as? Bool == true else {
            thens[then] = nil
            return done()
        }
    }
    private var thens: [UInt64: () -> Void] = [:]
    private var nextThen: UInt64 = 0
    // A Margin window closed: what the session kept for it goes (the core's, its loading bar's too). `quitting`: closed as
    // Margin quits, its space kept for the next launch (closed by the person: forgotten; the core's window_space.rs).
    func windowClosed(_ id: Int, quitting: Bool = false) {
        drive(core.input(["type": "windowClosed", "window": id, "quitting": quitting]))
    }

    // Whether the person sees Margin's windows (ShellHostedGlue `reportPresence`: the app in front, the Margin windows on
    // a Space shown), told on change only; what it means is the core's (pip.rs `Presence`).
    private var presenceSaid: String?
    private(set) var presenceTold = 0 // (the tests read it)
    func presence(front: String, shown: [Int], app: String? = nil, preparing: Bool = false) {
        let said = "\(front) \(shown.sorted()) \(preparing)"
        guard said != presenceSaid else { return }
        presenceSaid = said
        presenceTold += 1
        Diagnostics.note("Margin's windows: \(shown.isEmpty ? "none on a Space shown" : "\(shown.sorted()) on a Space shown"), in front: \(front == "app" || front == "panel" ? "\(front == "app" ? "another app" : "a panel app") (\(app ?? "?"))" : front == "margin" ? "Margin" : "an app Margin hosts")\(preparing ? " (Margin placing a hosted window)" : "")")
        drive(core.input(["type": "presence", "front": front, "shown": shown.sorted(), "preparing": preparing]))
    }

    // ---- the start (2026-11-18): the default browser first, behind "Getting you started" ----

    // The start screen (2026-11-19): while the default browser gets ready, Margin's window is the start screen
    // alone, nothing of Margin's usable; held up, what's wrong is said with Try Again and Continue Without Safari. The
    // core's (core/session/start.rs); whether it's up (typed: read per key press and menu check) and Try again's count
    // read here.
    var startupShown: Bool { core.startScreen }
    var startupRetries: Int { field(.start) { $0.first?.i0 ?? 0 } }
    static let startupLabel = SessionRules.constants["startupLabel"] as? String ?? ""
    static let startupSlow = SessionRules.constants["startupSlow"] as? String ?? ""
    static let startupNoLink = SessionRules.constants["startupNoLink"] as? String ?? ""

    // The start screen's Try Again and Continue Without Safari; the preparation over (ready, or not done).
    func startupRetry() { drive(core.input(["type": "startupRetry"])) }
    // A browser copy's link came up or went down (the shell's linkUp/linkDown): the core's waits for a link look again.
    /// A copy's link up or down (Safari's: the session's waits read again). `browser` at a link-up only: the core asks
    /// that copy once for its stored set to import, when it's never been imported (margin-core session/copy_set.rs).
    /// `privateAccess`: whether it's let into its browser's private windows, as its hello says it (session/private_window.rs).
    func linkChanged(profile: String, browser: String? = nil, privateAccess: Bool? = nil) {
        var input: JSONObject = ["type": "linked", "profile": profile]
        if let browser { input["browser"] = browser }
        if let privateAccess { input["privateAccess"] = privateAccess }
        drive(core.input(input))
    }
    /// The pages' windows a Margin that ended without its quit left, taken back by the engine: whose each is, as the copies
    /// number them, and the items open in it (margin-core session/came_back.rs).
    func cameBack(_ pages: [HostMarker.Page]) {
        drive(core.input(["type": "cameBack", "pages": pages.compactMap { p in
            p.target.map { ["host": $0.id.raw, "profile": p.profile ?? NSNull(), "item": p.item ?? NSNull(), "role": p.role, "windowId": p.copy, "items": p.items] }
        }]))
    }
    /// Margin's own settings changed (one kept from its Settings): the core tells the linked copies their page features
    /// again (margin-core session/page_settings.rs).
    func settingsChanged() { drive(core.input(["type": "settingsChanged"])) }
    // Margin quits (before the engine's quitAll): the core's copy requests made for it aren't waited for once unread.
    func marginQuits() { drive(core.input(["type": "quitting"])) }
    func startupSkip() { drive(core.input(["type": "startupSkip"])) }
    func preparationOver() { drive(core.input(["type": "preparationOver"])) }
    static let resumeKey = "MarginResumeLast"
    static func resumesLast(setting: Any?) -> Bool { setting as? Bool != false }

    // The item a Margin window showed last, of its space's items (the core's `last_item`), its target and the name its
    // loader says.
    func lastItem(ofWindow id: Int) -> (item: String, target: ItemTarget, name: String)? {
        guard let out = drive(core.input(["type": "lastItem", "window": id]))["reply"] as? JSONObject, let item = out["item"] as? String,
              let name = out["name"] as? String, let target = ItemTarget(json: out["target"]) else { return nil }
        return (item, target, name)
    }

    // The app whose icon the loader shows for an item (the core's `loader_app`).
    static func loaderApp(_ target: ItemTarget) -> String? {
        SessionRules.call(["rule": "loaderApp", "target": target.json])["app"] as? String
    }

    // ---- the launcher asked for ----

    // The palette's Settings or Archive in Margin's window (the UI's openLauncher): the core's (`open_launcher`).
    func openLauncher(windowId: Int?, settings: Bool) {
        let args: JSONObject = ["window": windowId ?? NSNull(), "settings": settings]
        drive(core.input(["type": "call", "flow": "openLauncher", "args": args]))
    }

    // ---- closing ----

    func close(_ item: String, target: ItemTarget?) async {
        _ = await call("close", ["item": item, "target": target?.json ?? NSNull()])
    }

    // ---- the default browser made ready at launch ----

    // Decided 2026-11-16: the person's default browser made ready in the background at Margin's launch, out
    // of sight (the core's `prepare_browser`, its four steps). Called by the shell once the library and the engine are
    // up; it never delays Margin's own window.
    func prepareBrowser(setting: String?) async {
        _ = await call("prepareBrowser", ["setting": setting ?? NSNull()])
    }

    // ---- the engine's Safari windows (HostEngine's requestSafariWindow, closeSafariWindow, safariLinked) ----

    // The shell's poll: the idle cards and pane windows closed, then Safari's own windows' sweep (SafariWaker.sweep: the
    // windows opened to wake a profile left open, the windows a Safari Margin started restored from its last session).
    func sweepRestoredSafariWindows() {
        closeIdleCards()
        closeIdlePaneWindows()
        waker.sweep()
    }

    // ---- a split's pane windows (docs/PEEK-SPLIT.md §4) ----

    // A profile's pane windows (`#pane1`…`#pane3`) in no Margin window's layout for `paneIdle` (15 minutes): given back
    // by their copies, their tabs with them (the shell's poll; the core's, core/session/events.rs `sweep_pane_windows`).
    func closeIdlePaneWindows() {
        drive(core.input(["type": "sweepPaneWindows"]))
    }
    // The profiles a window is being asked of right now, every Safari window Margin has made (the copies' ids): never
    // swept. (The core's, written by its window asks.)
    var requesting: Set<String> { field(.requesting) { Self.texts($0) } }
    var made_: Set<Int> { field(.made) { Set($0.map(\.i0)) } }

    // A profile's copy linked, waking it through Safari's menu if it has no window (SafariWaker.linked).
    func safariLinked(_ profile: String?, wakeIf wanted: (() -> Bool)? = nil) async -> Bool {
        await waker.linked(profile, wakeIf: wanted)
    }
    // Safari's copy isn't there yet after a while: the hosting window's loader says so, or no longer (the waker's).
    func sayLinkSlow(_ on: Bool) { if let w = hostingWindow { held(w)?.setCopySlow(on) } }
    // Whether a show waiting on profile `p`'s link is still wanted: no other item asked for in a Margin window since
    // (the core's, typed: the waker's look).
    func linkWanted(_ p: String) -> Bool { core.linkWanted(p) }
    // Whether profile `p`'s copy will link again by itself (a window Margin made of it still hosted): no press meanwhile
    // (the core's, typed: the waker's look).
    func relinkExpected(_ p: String) -> Bool { core.relinkExpected(p) }
    func secs(since t: Double) -> String { String(format: "%.1f", now() - t) }
    // Safari's own window mechanics (the presses, the woken windows, the restored windows' sweep): SafariWaker.swift.
    private(set) lazy var waker = SafariWaker(session: self)
    var wokenByMenu: [String: [Int]] { waker.wokenByMenu }
    var unopenable: Set<String> { waker.unopenable }
    // Safari's profile names readable now: the waker's own look, and the web items held in the default profile only
    // because theirs couldn't be opened moved into their own (the core's, core/session/hosting.rs `profile_names_known`).
    func profileNamesChanged() {
        waker.namesChanged()
        drive(core.input(["type": "profileNamesKnown"]))
    }

    // The profile a web item of `space` opens in: `p` when it's linked or can be woken; else the default one, said in the
    // sidebar (the core's, core/session/hosting.rs).
    private func profileFallback(_ p: String, space: String?) async -> String {
        await call("profileFallback", ["profile": p, "space": space ?? NSNull()]) as? String ?? p
    }
    // The windows opened only to wake a profile, closed by its copy (SafariWaker.closeWoken).
    func closeWoken(_ p: String, except made: Int? = nil, why: String = "") async {
        await waker.closeWoken(p, except: made, why: why)
    }

    // The engine's asks of the session (core/session/hosting.rs): a window of a profile's copy made for hosting in its
    // role, one closed by its copy, one into full screen or out of it, one brought in front.
    func requestSafariWindow(_ profile: String?, role: SafariRole = .main) async -> HostSafariWindow? {
        guard let made = await call("requestWindow", ["profile": profile ?? NSNull(), "role": role.description]) as? JSONObject, let id = int(made["id"]) else { return nil }
        return HostSafariWindow(id: id, bounds: Self.copyRect(made["bounds"]))
    }

    // A Chrome, Edge or Firefox window for a web item, made by its copy (the core's `requestWindow` with the item: its own window,
    // `Options::item_windows`); no item: the profile's in its role (the preview card's).
    func requestBrowserWindow(_ profile: String?, item: String?, role: SafariRole = .main, background: Bool = false) async -> HostSafariWindow? {
        guard let made = await call("requestWindow", ["profile": profile ?? NSNull(), "role": role.description, "item": item ?? NSNull(), "background": background]) as? JSONObject, let id = int(made["id"]) else { return nil }
        return HostSafariWindow(id: id, bounds: Self.copyRect(made["bounds"]), there: made["there"] as? Bool == true)
    }

    // Its browser's toolbar in that window for a moment, or out of it again (the core's `itemToolbar`): the item's window from
    // then on. `on` nil: only asked how it is.
    func itemToolbar(_ profile: String?, item: String, on: Bool?, bounds: CGRect?, background: Bool) async -> HostToolbarWindow? {
        var args: JSONObject = ["profile": profile ?? NSNull(), "item": item]
        if let on { args["on"] = on }
        if background { args["background"] = true }
        if let b = bounds { args["bounds"] = ["x": b.minX, "y": b.minY, "width": b.width, "height": b.height] }
        guard let made = await call("itemToolbar", args) as? JSONObject, let id = int(made["id"]) else { return nil }
        let page = (made["page"] as? JSONObject).flatMap { p in num(p["width"]).flatMap { w in num(p["height"]).map { CGSize(width: w, height: $0) } } }
        return HostToolbarWindow(window: HostSafariWindow(id: id, bounds: Self.copyRect(made["bounds"])), page: page, color: Self.pageColor(made["color"]), behind: made["behind"] as? Bool == true)
    }

    // What's on the page of that window (its copy's id) held in its place while its toolbar comes or goes (`holdPage`). `on` nil:
    // told once it's drawn in that window, one just made.
    func holdPage(_ profile: String?, _ window: Int, on: Bool?) async -> Bool {
        await call("holdPage", ["profile": profile ?? NSNull(), "windowId": window, "on": on ?? NSNull()]) as? Bool == true
    }

    private static func pageColor(_ v: Any?) -> NSColor? { // `#rrggbb`
        guard let s = v as? String, s.count == 7, s.hasPrefix("#"), let n = Int(s.dropFirst(), radix: 16) else { return nil }
        return NSColor(srgbRed: CGFloat(n >> 16 & 255) / 255, green: CGFloat(n >> 8 & 255) / 255, blue: CGFloat(n & 255) / 255, alpha: 1)
    }

    private static func copyRect(_ v: Any?) -> CGRect? {
        guard let b = v as? JSONObject, let x = num(b["x"]), let y = num(b["y"]), let w = num(b["width"]), let h = num(b["height"]) else { return nil }
        return CGRect(x: x, y: y, width: w, height: h)
    }

    // The copy of a browser a page that names no profile opens in (`BrowserCopyKept`).
    func firstProfile(_ browser: String) -> String? { copiesKept.pick(browser, linked: links.browserProfiles(browser), now: now(), wait: options.keptCopyWait) }

    // Chrome's or Edge's copy of `profile` linked (empty: any of that browser's), for the core's `ensureLinked { profile,
    // browser }` (margin-core session/hosting.rs `browser_copy`). Linked already: at once. Not running: started by the
    // engine as a first open starts an app (no window of its own, no Dock icon; quit with Margin), its copy waited for
    // (`browserLinkWait`). One a Margin that ended left, or that's quitting, is waited out and started again
    // (HostBrowser.swift `startBrowser`). The person's own, open outside Margin: left alone, `why: "outside"` (its card).
    // Not started: `why: "start"`; Margin not added to it or turned off, as its files say: `missing`, `off`; started, and its
    // copy didn't link: `silent` (margin-core session/failed.rs: the page's card says each).
    func browserLinked(_ browser: String, profile: String) async -> JSONObject {
        func linkedNow() -> String? {
            profile.isEmpty ? firstProfile(browser) : links.browserProfiles(browser).contains(profile) ? profile : nil
        }
        if let p = linkedNow() { return ["linked": true, "profile": p] }
        let name = HostEngine.browserName(browser)
        guard let bundle = HostTarget.itemBrowser(browser)?.bundle else { return ["linked": false, "why": "start"] }
        if let step = engine.lacksAccess { return ["linked": false, "why": step.rawValue] }
        // Only a link we remember can justify starting a browser for a page.
        if engine.launchedPid(bundleId: bundle) == nil, let said = await browserFiles(browser)?.extensionState,
           said == "missing" || said == "off" { return ["linked": false, "why": said] }
        guard await engine.start(bundleId: bundle) != nil else {
            // (Looked at only now: whether it's the person's isn't known before the engine has dealt with what the last
            // Margin left.)
            if engine.appRuns(bundleId: bundle) == true, engine.launchedPid(bundleId: bundle) == nil {
                note("\(name) runs, opened outside Margin, with no copy of Margin linked\(profile.isEmpty ? "" : " for that profile"): not started again")
                return ["linked": false, "why": "outside"]
            }
            note("\(name) couldn't be started")
            return ["linked": false, "why": "start"]
        }
        let started = now()
        while now() - started < options.browserLinkWait {
            if let p = linkedNow() {
                note("\(name)'s copy linked \(secs(since: started)) s after its start")
                return ["linked": true, "profile": p]
            }
            await sleep(options.every * 4)
        }
        note("\(name)'s copy not linked within \(Int(options.browserLinkWait)) s (Margin not in it, turned off, or its host file missing: Settings › Browser)")
        browserSilent?(browser)
        return ["linked": false, "why": "silent"]
    }

    // A browser's private window, asked for by the core now that the engine holds its browser's turn: of its copy, or by its
    // own menu (margin-core session/private.rs `private_window`). Nil: no longer waited for.
    func requestPrivate(_ host: HostID, _ bounds: CGRect?) async -> PrivateAsk? {
        var args: JSONObject = ["host": host.raw]
        if let b = bounds { args["bounds"] = Self.place(b) }
        guard let said = await call("privateWindow", args) as? JSONObject else { return nil }
        if said["made"] as? Bool == true { return .made }
        // (Its copy made it a window of its page alone: where that is, and whether it's sure of it.)
        if said["bare"] as? Bool == true { return .bare(Self.place(of: said["window"]) ?? bounds, unknown: said["unknown"] as? Bool == true) }
        if said["menu"] as? Bool == true { return .menu(said["address"] as? String) }
        return .not((said["why"] as? String).flatMap(HostStep.init(rawValue:)) ?? .window)
    }
    // A window of a browser's that nobody asked for: the host it is from now on; nil: a page's, as one of its copies says.
    func strayWindow(_ browser: String, _ bounds: CGRect) async -> HostTarget? {
        guard let raw = await call("strayWindow", ["browser": browser, "bounds": Self.place(bounds)]) as? String, let number = raw.split(separator: "#").last.flatMap({ Int($0) }) else { return nil }
        let target = HostTarget.privateWindow(browser, number)
        return target.id.raw == raw ? target : nil
    }
    private static func place(of window: Any?) -> CGRect? {
        guard let w = window as? JSONObject, let x = num(w["left"]), let y = num(w["top"]), let width = num(w["width"]), let height = num(w["height"]), width > 0, height > 0 else { return nil }
        return CGRect(x: x, y: y, width: width, height: height)
    }
    // A window with no address field that no pick made, in a browser Margin runs: what its copies say of it (`hostWindows`).
    func leftPrivate(_ browser: String, _ at: CGRect, shown: Int) async -> LeftPrivate {
        guard let said = await copiesWindows(browser), !said.contains(where: { $0.lists(at) }) else { return .no }
        if said.contains(where: { $0.own.contains { HostEngine.stands($0, at) } }) { return .own }
        // (Safari's private windows are of no profile: each copy may count the same ones.)
        let counts = said.map(\.privates), there = Browsers.named(browser)?.tabbed == true ? counts.max() ?? 0 : counts.reduce(0, +)
        return there > shown ? .more : .no
    }
    // Whether one of them lists a window there: a normal one, never a private one. Nil: they didn't all say.
    func listsWindow(_ browser: String, _ at: CGRect) async -> Bool? { await copiesWindows(browser)?.contains { $0.lists(at) } }

    // What each copy of a browser's says of its windows now: where the normal ones are, where the private ones it made for
    // Margin's pages are, and how many private ones there are. Nil: none is linked, or one didn't say (it can't rule a window
    // out): in 2 s, as Safari can lose an answer.
    private struct CopyWindows {
        var places: [CGRect], own: [CGRect], privates: Int
        func lists(_ at: CGRect) -> Bool { places.contains { HostEngine.stands($0, at) } }
    }
    private func copiesWindows(_ browser: String) async -> [CopyWindows]? {
        let copies = links.browserProfiles(browser)
        var out: [CopyWindows] = []
        for profile in copies {
            guard let answer = await windowsSaid(profile), let windows = answer["windows"] as? [JSONObject] else { return nil }
            let places = windows.compactMap { Self.place(of: $0) }
            guard places.count == windows.count else { return nil } // (an older copy knows its tabs, not where they are)
            func more(_ key: String) -> [CGRect] { (answer[key] as? [JSONObject] ?? []).compactMap { Self.place(of: $0) } }
            out.append(CopyWindows(places: places + more("others"), own: more("privatePages"), privates: int(answer["private"]) ?? 0))
        }
        return out.isEmpty ? nil : out
    }
    private func windowsSaid(_ profile: String) async -> JSONObject? {
        await withCheckedContinuation { (k: CheckedContinuation<JSONObject?, Never>) in
            var waits = true
            func ends(_ said: JSONObject?) {
                guard waits else { return }
                waits = false
                k.resume(returning: said)
            }
            startNow { ends(await self.links.request(profile: profile, "hostWindows", [:]).result) }
            guard waits else { return }
            Task { await self.sleep(2); ends(nil) }
        }
    }
    private static func place(_ b: CGRect) -> JSONObject { ["x": Double(b.minX), "y": Double(b.minY), "width": Double(b.width), "height": Double(b.height)] }

    // Where the front window's space would open its next page: its Safari profile (core/session/hosting.rs `profileAhead`),
    // that window, and its page area as its launcher has it.
    func pagesAhead() async -> (profile: String, window: Int, placement: HostPlacement?)? {
        guard let w = window(nil), let profile = await call("profileAhead", ["window": w.id]) as? String else { return nil }
        return (profile, w.number, w.idlePlacement ?? w.hostedPlacement)
    }

    func closeSafariWindow(_ profile: String?, _ windowId: Int) async -> Bool {
        await call("closeWindow", ["profile": profile ?? NSNull(), "windowId": windowId]) as? Bool == true
    }

    // The keys an app reads as it starts still held as the engine is to start it (HostEngine `onKeysHeld`, margin-core
    // host/keys.rs: their symbols; nil: let go, or given up): told to the Margin window it's opened for (an open's or a
    // layout's, else the one hosting, else the one in front: the browser started at Margin's start), whose loader says
    // to let go of them, with the app's name (the catalog's).
    func keysHeld(_ id: HostID?, bundle: String, _ keys: [String]?) {
        // (Which window says so, and which is cleared, is the core's: core/session/events.rs `keys_held`.)
        let r = drive(core.input(["type": "keysHeld", "host": id?.raw ?? NSNull(), "bundle": bundle, "keys": keys ?? NSNull()]))["reply"] as? JSONObject
        if let was = int(r?["clear"]) { held(was)?.setKeysHeld(nil, app: nil) }
        if let keys, let w = int(r?["window"]).flatMap({ held($0) }) { w.setKeysHeld(keys, app: r?["app"] as? String) }
    }

    // What the engine says happened outside Margin: an app or its window gone, its items have no page any more.
    func hostEvent(_ event: HostEvent) {
        // (What each means for the session is the core's: core/session/events.rs.)
        let (kind, id): (String, HostID)
        switch event {
        case .revealed(let h): (kind, id) = ("revealed", h)
        case .quitByUser(let h): (kind, id) = ("quitByUser", h)
        case .windowClosed(let h): (kind, id) = ("windowClosed", h)
        case .closed(let h): (kind, id) = ("closed", h)
        case .releasedSafariWindow(let profile, let role, let number):
            // A failed first open never became a host. Keep the sweep exclusion,
            // but don't send keys, page layout or future shows to this window.
            let key = SafariKey(resolve(profile), role)
            if safariWindows[key] == number { safariWindows[key] = nil }
            return
        case .broughtForward(let h): (kind, id) = ("broughtForward", h)
        case .unshown(let h): (kind, id) = ("unshown", h)
        default: return
        }
        drive(core.input(["type": "hostEvent", "kind": kind, "host": id.raw]))
    }

    // ---- the page area moved (the sidebar's width, another theme, another display) ----

    // A Margin window's page area changed (its setPageRect; a split's panes laid out again): the core's
    // (core/session/page_area.rs). Every frame of a drag comes here: Margin's own window's page is read in the core and
    // the frame told to the engine through the typed follow, no JSON (`margin_session_page_rect`); a window with no page
    // in the core (a test's) through the ports.
    func pageRectChanged(_ window: HostedWindow) {
        hold(window)
        if let f = window.pageFrame {
            // (Where its page draws the preview card's page, as the window measures it: the core decides if a card is there.)
            let card = window.cardRect?.raw
            let said: UInt8 = withUnsafePointer(to: card ?? MarginRect()) { cp in
                let cardAt = card == nil ? nil : cp
                if var d = f.display?.raw { return margin_session_page_rect(core.pointer, Int64(window.id), f.page, f.content.raw, &d, cardAt) }
                return margin_session_page_rect(core.pointer, Int64(window.id), f.page, f.content.raw, nil, cardAt)
            }
            if said == 2 { runSoon() }
        } else {
            drive(core.input(["type": "pageRect", "window": window.id]))
        }
    }

    // A drag's frame the one shown follows (the core's typed `follow`): the page area, the other visible hosts' rects.
    func follow(_ p: MarginPlacement, _ rects: UnsafeBufferPointer<MarginHostRect>) {
        let placement = HostPlacement(page: CGRect(p.page), area: CGRect(p.area), display: CGRect(p.display))
        guard !rects.isEmpty else { return engine.follow(placement) }
        var out: [HostID: CGRect] = [:]
        for r in rects { out[hostID(r.host, r.len)] = CGRect(r.rect) }
        engine.follow(placement, rects: out)
    }
    // (The ids a drag's frames name, made once: a drag names the same few each frame.)
    private var frameHosts: [HostID] = []
    private func hostID(_ p: UnsafePointer<UInt8>?, _ n: Int) -> HostID {
        let bytes = UnsafeBufferPointer(start: p, count: p == nil ? 0 : n)
        if let had = frameHosts.first(where: { $0.raw.utf8.elementsEqual(bytes) }) { return had }
        let id = HostID(raw: String(decoding: bytes, as: UTF8.self))
        if frameHosts.count >= 16 { frameHosts.removeFirst() }
        frameHosts.append(id)
        return id
    }

    // The Margin window whose sidebar's edge is being dragged, and whether the one shown follows it live (the core's).
    var resizing: Int? { core.drag.window }
    var following: Bool { core.drag.following }

    // A change of a Margin window's sidebar's width began (a drag of its edge or a split's divider: the page says so at
    // the first change of the width), or is over (its last layout reported first: ui/behaviors/resize.ts): the core's.
    // `keep`: the page area's size its follow keeps, only its place following (a theme switch's card motion).
    func sidebarResizing(_ window: HostedWindow, _ on: Bool, divider: Bool = false, keep: CGSize? = nil) {
        hold(window)
        var input: JSONObject = ["type": "sidebarResizing", "window": window.id, "on": on, "divider": divider]
        if let keep { input["keep"] = ["width": keep.width, "height": keep.height] }
        drive(core.input(input))
    }

    // ---- the palette ----

    // An installed app picked (`app.open`) in a Margin window (nil: the front one): the core's (requests.rs).
    func openApp(_ bundleId: String, windowId: Int?) {
        let args: JSONObject = ["bundle": bundleId, "window": windowId ?? NSNull()]
        drive(core.input(["type": "call", "flow": "openApp", "args": args]))
    }
    // One that comes up by itself (HostEngine `comesBack`), in the front window. `late`: only while its page is still the empty
    // one that app's row left. Whether it's shown.
    func appComesBack(_ bundleId: String, late: Bool) async -> Bool {
        await call("openApp", ["bundle": bundleId, "window": NSNull(), "late": late]) as? Bool == true
    }

    // A link another app opened, in a Margin window (nil: the front one): the core's (links.rs: its rule's space, else
    // the window's; only http(s)).
    // With where the person was (`front`) and the display area they're on (a quick window's: links.rs, quick.rs); the
    // core's way said back (`then`: `quick`, `card`, `item`, `kept`, `refused`).
    func openLink(_ url: String, windowId: Int?, front: String = "", area: CGRect? = nil, then: @escaping @MainActor (String, CGRect?, String?) -> Void = { _, _, _ in }) {
        var args: JSONObject = ["url": url, "window": windowId ?? NSNull()]
        if !front.isEmpty { args["front"] = front }
        if let area { args["area"] = ["x": area.minX, "y": area.minY, "width": area.width, "height": area.height] }
        Task { @MainActor in
            let answer = await call("openLink", args) as? JSONObject
            // (A quick window's frame as its browser put it: the shell brings it in front by it.)
            let b = answer?["bounds"] as? JSONObject
            let n = { (k: String) in (b?[k] as? NSNumber).map { CGFloat(truncating: $0) } }
            let frame = n("x").flatMap { x in n("y").flatMap { y in n("width").flatMap { w in n("height").map { h in CGRect(x: x, y: y, width: w, height: h) } } } }
            then((answer?["way"] as? String) ?? "", frame, answer?["quickId"] as? String)
        }
    }

    // The official upload, played in Safari: nothing bundled (the core's OWN_APP_SURPRISE; the tests read it here).
    static let ownAppSurprise = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"

    // A web item's history in its Safari window (the copy's goBack, goForward, reload for its tab): the core's
    // (core/session/navigate.rs).
    func navigate(_ type: String, windowId: Int?) {
        drive(core.input(["type": "navigate", "kind": type, "window": windowId ?? NSNull()]))
    }

    // ---- what the UI asks ----

    // The settings the UI's requests read (the profile source's: a search's engine, the favorites' scope), the core's
    // `settings` port.
    var uiSettings: () -> JSONObject? = { nil }

    // A request the UI makes: its route, the core's (core/session/ui.rs `ui_request`; LibraryWindowSource carries it out).
    func uiRequest(_ type: String, _ payload: JSONObject) -> JSONObject {
        drive(core.input(["type": "ui", "kind": type, "payload": SessionRules.json(payload)]))["reply"] as? JSONObject ?? [:]
    }

    // macOS's web search record as read (SearchEngineRecord.swift): the palette's engine, the core's
    // (core/session/suggest.rs).
    func searchEngine(identifier: String?, name: String?) {
        drive(core.input(["type": "searchEngine", "identifier": identifier ?? NSNull(), "name": name ?? NSNull()]))
    }

    // A suggestions request's answer (`status` 0: none): what the window's page is told (`push`), the next request
    // (`fetch`).
    func suggestAnswer(window: Int, seq: Int, status: Int, body: String) -> JSONObject {
        drive(core.input(["type": "suggestAnswer", "window": window, "seq": seq, "status": status, "body": body]))["reply"] as? JSONObject ?? [:]
    }

    // ---- what the UI draws ----

    // The windows of a copy's that Margin draws (Shell.tellDrawn's `drawn`): a Safari copy's every role's for its profile.
    func drawnWindows(browser: String, profile: String) -> [Int64] { core.drawnWindows(browser: browser, profile: profile) }

    // The UI's number for an item with a page, and back (the core's: given in order of first use).
    func number(ofItem item: String) -> Int { core.number(item) }
    func item(ofTab number: Int) -> String? { core.item(ofTab: number) }
    // An open item's row number, as the UI has it (nil: not open, or never numbered). DEV-HOOK: the dev hook's `ui`.
    func openRow(ofItem item: String) -> Int? { core.openRow(item) }

    // What Margin's windows draw, as its text (the core's, one call a draw: core/session/mod.rs `state_text`): the
    // library's snapshot (stored values' shape) with the items that have a page as open tabs of the Margin window
    // hosting them, the one shown active there (which, their numbers, in front, visible, their sound: `live_plan`; each
    // its tab as the UI takes it, state/model.ts tabRecord's shape: its page, the pin or favorite it's the tab of and
    // the name the person gave it, only with a value), and `tail` (the profile's settings and site icons) spliced in.
    // `window`: the Margin window that draws it, its own item in front (also while another hosts); nil: the hosting one's.
    func stateText(tail: String = "", window: Int? = nil) -> String { core.state(tail: tail, window: window) }

    // ---- helpers ----

    // A web item's Safari profile: its own, else the default profile's copy (or, when only others have linked, the
    // first): the core's session/choice.rs `resolve`.
    func resolve(_ profile: String?) -> String {
        if let profile { return profile }
        return SessionRules.call(["rule": "resolve", "profile": NSNull(), "linked": links.safariProfiles()])["profile"] as? String ?? Self.defaultSafariProfile
    }

    func wait(_ seconds: Double, _ done: () -> Bool) async -> Bool {
        var left = seconds
        while true {
            if done() { return true }
            if left <= 0 { return false }
            await sleep(options.every)
            left -= options.every
        }
    }
}

// What Margin's windows draw with the library on (ShellHostedGlue.swift): the library's spaces, pins, folders and
// items, with what the session has open (the core's text, `stateText`); Margin's own settings, theme settings and site
// icons, in the library's set too (DataSetWindowSource's `drawnText`, its text kept between its changes).
final class LibraryWindowSource: MarginWindowSource {
    let library: Library
    let session: HostedSession
    let profileSource: DataSetWindowSource
    var onChange: (() -> Void)?
    // A theme imported or linked (the core's `theme` route, docs/THEME-STORE.md §1): the shell's (ShellThemes.swift
    // `themeAsked`), with the window that asked.
    var onBring: ((String, JSONObject, Int?) -> Void)?
    var onTheme: ((String, JSONObject, Int?) -> Void)?
    // Settings › Brief (the core's `brief` route, docs/BRIEF.md §5): the shell's (ShellBrief.swift), with the window that asked.
    var onBrief: ((String, JSONObject, Int?) -> Void)?
    var onAsk: ((JSONObject, Int?) -> JSONObject)?
    var onHistoryClear: ((JSONObject) -> Void)?
    var onHand: ((String) -> Void)?
    // The engine's suggestions to ask for (the core's `suggest` route's `fetch`): the shell's (ShellHostedGlue.swift
    // `fetchSuggestions`).
    var onSuggest: ((JSONObject) -> Void)?
    // The command bar's New Window (the core's `newWindow` route): a Margin window of its own, as ⌘N makes it
    // (ShellHostedGlue.swift: MarginWindows.openNew), from the window it was asked in (its id; nil: not said).
    // `private`: a private one (⇧⌘N, the command bar's New Private Window, Open in Private Window with none open).
    // `opens`: a page is on its way to it: no command bar over it.
    var onNewWindow: ((_ from: Int?, _ private: Bool, _ opens: Bool) -> Void)?
    // Settings in a normal window, one opened for it if there's none (a private window's card, only private ones open).
    var onSettingsWindow: (() -> Void)?
    // A private window's line about its browser's switch (`private.allow`): that browser's own page for it (ShellBrowsers.swift
    // `privateSwitch`).
    var onPrivateAllow: ((String) -> Void)?
    // A Settings › Browser button, or a page card's (`browser.fix`: a browser, what to do): the shell's (ShellBrowsers.swift
    // `browserFix`).
    var onBrowserFix: ((String, String) -> Void)?
    // Margin's own updates, a button of Settings or of a notice (`updates`: what to do; updates/ShellUpdates.swift).
    var onUpdates: ((String) -> Void)?
    // An error in a script of Margin's own page: where in it, nothing of what it says (app/shared/host/script-errors.ts; ErrorReports.swift).
    var onScriptError: ((String) -> Void)?
    // A page card's button for what's in macOS (`failed.fix`: the card's why): the shell's (CardFixes.swift).
    var onCardFix: ((String) -> Void)?

    init(library: Library, session: HostedSession, profileSource: DataSetWindowSource) {
        self.library = library
        self.session = session
        self.profileSource = profileSource
        library.observe { [weak self] _ in self?.onChange?() }
        profileSource.onChange = { [weak self] in self?.onChange?() }
        let before = session.onChange
        session.onChange = { [weak self] in before?(); self?.onChange?() }
        session.uiSettings = { [weak profileSource] in profileSource?.drawnSettings }
        profileSource.onSettings = { [weak session] in session?.settingsChanged() }
    }

    func stateText(window: Int? = nil) -> String { stateText(window: window, icons: true) }
    func stateText(window: Int?, icons: Bool) -> String { session.stateText(tail: profileSource.drawnText(icons: icons), window: window) }
    var iconsRev: Int { profileSource.iconsRev }
    // (A private window has no space of the library's: it keeps the theme of the window it came from, and it's dark.)
    func spaceTheme(window: Int) -> String? { if let its = privateThemes[window] { its } else { library.spaceTheme(window: window) } }
    func spaceAppearance(window: Int) -> SpaceAppearance? { privateThemes[window] != nil ? .dark : library.spaceAppearance(window: window) }
    private var privateThemes: [Int: String?] = [:]
    func privateOpened(_ window: Int, from other: Int?) { privateThemes[window] = .some(spaceTheme(window: other ?? window)) }
    func privateClosed(_ window: Int) { privateThemes[window] = nil }
    func mayPrivately(window: Int, _ name: String) -> Bool { session.mayPrivately(window, name) }

    // A request the UI makes, routed by the core (core/session/ui.rs `ui_request`: an open item's row by the UI's number
    // mapped back to its item, the settings' own, the pasteboard's, the session's flows, `addFavorite`'s scope from the
    // settings, ⌘W, the requests that need nothing): carried out here as it says.
    @discardableResult func perform(_ type: String, _ payload: JSONObject) -> JSONObject? {
        // (Asked for a private window: only what its page may, whoever asks.)
        if let window = int(payload["windowId"]), session.isPrivate(window), !session.mayPrivately(window, type) { return MarginWindowController.notPrivately }
        if type == "settings.login" {
            WindowLogin.show()
            return ["ok": true, "result": NSNull()]
        }
        if type == "settings.about" {
            if !PrivateCalls.inTests { NSApp.orderFrontStandardAboutPanel(nil) }
            return ["ok": true, "result": NSNull()]
        }
        if type == "updates" {
            guard let what = payload["do"] as? String, let onUpdates else { return ["ok": false, "error": "no updates here"] }
            onUpdates(what)
            return ["ok": true, "result": NSNull()]
        }
        if type == "scriptError" {
            if let at = payload["at"] as? String { onScriptError?(at) }
            return ["ok": true, "result": NSNull()]
        }
        if type == "browser.fix" {
            guard let browser = payload["browser"] as? String, let action = payload["action"] as? String, let onBrowserFix else { return ["ok": false, "error": "not a browser fix"] }
            onBrowserFix(browser, action)
            return ["ok": true, "result": NSNull()]
        }
        if type == "failed.fix" {
            guard let why = payload["why"] as? String, let onCardFix else { return ["ok": false, "error": "not a card's fix"] }
            onCardFix(why)
            return ["ok": true, "result": NSNull()]
        }
        let reply = session.uiRequest(type, payload)
        if type == "private.allow" { onPrivateAllow?(privateBrowser(reply, window: int(payload["windowId"]))) }
        switch reply["route"] as? String {
        case "none" where ["app.open", "goBack", "goForward", "reload", "stop"].contains(type):
            // These presses start a flow without a return value. Ask can acknowledge the request.
            return ["ok": true, "result": true]
        case "chat":
            guard let event = reply["event"] as? JSONObject else { return nil }
            return onAsk?(event, int(reply["window"]))
        case "answer":
            if let url = reply["pasteboard"] as? String {
                let pb = NSPasteboard.general
                pb.clearContents()
                pb.setString(url, forType: .string)
            }
            return reply["value"] as? JSONObject
        case "perform":
            let outcome = library.perform(reply["action"] as? String ?? type, reply["payload"] as? JSONObject ?? [:])
            if type == "historyClear", outcome.ok { onHistoryClear?(payload) }
            else if outcome.ok, !outcome.changed.isEmpty { onHand?(type) }
            return answer(outcome)
        case "settings":
            let answer = profileSource.perform(reply["kind"] as? String ?? type, reply["payload"] as? JSONObject ?? [:])
            if answer?["ok"] as? Bool == true { onHand?(type) }
            return answer
        case "bring":
            onBring?(reply["name"] as? String ?? type, reply["payload"] as? JSONObject ?? [:], int(reply["window"]))
            return nil
        case "theme":
            onTheme?(reply["name"] as? String ?? type, reply["payload"] as? JSONObject ?? [:], int(reply["window"]))
            return nil
        case "brief":
            onBrief?(reply["name"] as? String ?? type, reply["payload"] as? JSONObject ?? [:], int(reply["window"]))
            return nil
        case "suggest":
            if let fetch = reply["fetch"] as? JSONObject { onSuggest?(fetch) }
            return reply["value"] as? JSONObject
        case "newWindow" where reply["settings"] as? Bool == true:
            onSettingsWindow?()
            return ["ok": onSettingsWindow != nil, "result": true]
        case "newWindow":
            guard let onNewWindow else { return ["ok": false, "error": "no Margin windows"] }
            onNewWindow(int(reply["window"]), reply["private"] as? Bool == true, reply["opens"] as? Bool == true)
            return ["ok": true, "result": true]
        default:
            return nil
        }
    }

    // Whose switch a private window's line is about: as the core answers it, else as the window's state names it.
    private func privateBrowser(_ reply: JSONObject, window: Int?) -> String {
        let value = reply["value"] as? JSONObject, result = value?["result"] as? JSONObject
        let said = [reply["browser"], value?["browser"], result?["browser"]].lazy.compactMap { $0 as? String }.first
        let state = said != nil ? nil : window.flatMap { (try? JSONSerialization.jsonObject(with: Data(session.stateText(window: $0).utf8))) as? JSONObject }
        let name = said ?? (state?["privateWindow"] as? JSONObject)?["browser"] as? String ?? ""
        return Browsers.all.first { [$0.id, $0.name].contains(name) }?.id ?? name
    }

    private func answer(_ out: LibraryOutcome) -> JSONObject {
        out.ok ? ["ok": true, "result": out.result ?? NSNull()] : ["ok": false, "error": out.error ?? "refused"]
    }

    // A search's address with an engine's (`template`: https, `%s` the query), else Google's, as Safari's default: the
    // core's session/ui.rs `search_url`, as its own searches make it with the engine macOS names (core/session/suggest.rs).
    static func searchUrl(_ query: String, template: String?) -> String {
        SessionRules.call(["rule": "searchUrl", "query": query, "template": template ?? NSNull()])["url"] as? String ?? ""
    }
}

extension HostedSession.Options {
    // As the core takes them (core/session/mod.rs `Options`: it reads the ones its flows use).
    var json: JSONObject {
        ["firstCopiesPace": firstCopiesPace, "pressPace": pressPace, "wakePresses": wakePresses, "linkSayEvery": linkSayEvery,
         "hostsWindowed": hostsWindowed, "fullScreenWait": fullScreenWait, "pageWait": pageWait, "every": every, "safariBundles": safariBundles.sorted(),
         "closesRestoredSafariWindows": closesRestoredSafariWindows, "preparesBrowser": preparesBrowser,
         "prepareWindowWait": prepareWindowWait, "refitRetryAfter": refitRetryAfter, "resumesLast": resumesLast,
         "startupWait": startupWait, "pictureWait": pictureWait, "wokenLate": wokenLate, "wokenGrace": wokenGrace,
         "cycleWindow": cycleWindow, "cycleHold": cycleHold, "paneIdle": paneIdle, "quitWait": quitWait ?? NSNull(),
         "browsers": browsers, "itemWindows": itemWindows, "itemWindowType": itemWindowType, "anyBrowserProfile": true,
         "itemBand": Double(HostEngine.titleBand), "readyAhead": readyAhead, "privateWindows": privateWindows]
    }
}

extension SafariRole {
    // From its `description` (`main`, `card`, `pane1`…), as the core names it.
    nonisolated init?(name: String) {
        if name == "main" { self = .main; return }
        guard let role = SafariRole(suffix: Substring(name)) else { return nil }
        self = role
    }
}
