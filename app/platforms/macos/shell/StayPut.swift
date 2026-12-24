// A hosted app's window never leaves the place Margin gave it (asked for by the person, 2026-12-23: "i
// shouldn't be able to drag the apps at all").
//
// A window is only ever moved by the pull after a press, never by the press. So the press tap (PaneClickTap.swift) lets
// every press in a hosted window go on at once, as it came, and minds the pull. What a pull is meant for:
// - In a title bar Accessibility says (`GroundLook`, asked beside the press). A slider, a field, a tab, a menu, the
//   document's icon: the pull goes on. The title, the empty title bar, what's empty in the toolbar: none of it does, from
//   the first point on.
// - Anywhere else nothing can say so beforehand (a window that moves by its background, a title bar an app draws itself, a
//   web page's `app-region`): what tells is the window. The pull's first step goes on as one of 2 pt (`steps`), and the
//   window's bounds are looked at. They changed (1 or 2 pt, 4-14 ms later on 27.3): the pull was the window's; it's put
//   back, and nothing of the rest of that pull goes on. They didn't within a moment (`wait`), its app having answered since
//   (`AppAnswer`: a busy one moves its window late, by all it was pulled till then): it's something in the app (text, a
//   map, a row dragged), and goes on from where the pointer is, about a frame late, once. In a title bar by three more
//   steps first: one an app draws itself can follow only a longer pull (6 pt in one).
// - And as long as the button is down its bounds are looked at: a window that goes later is put back too, and that app
//   given more time from then on.
// Its corners, which size it, are held by their place. So is a second click in its title bar (zoom, fill or minimize, as
// the person has it set) or at an edge (the window grown to the screen's): not passed on.
//
// (Tried and no use on 27.3, 2026-12-23: another event number on the pull than on the press, said to have macOS 27 ignore a
// window's drag: it moved all the same, and a drawing view got nothing of the pull. The second click passed on as a single
// one: AppKit counts for itself and zooms.)
//
// Nothing is posted or copied, and the pointer waits for no busy app (25 ms at most, in a title bar only). Public
// functions only.

import AppKit
import ApplicationServices

// What lies at a press in the top of an app's window, asked as the press goes on and read when its pull begins.
nonisolated final class GroundLook: @unchecked Sendable {
    enum Under: Equatable, Sendable {
        case control // takes a pull of its own (a slider, a field, a tab, a menu)
        case ground(String, sure: Bool) // its title bar's own (the roles up to the window); `sure`: a pull there moves the window
        case button // takes a press, not a pull: tried as any other place is, and nothing learned from it
        case content // below its title bar
        case unknown // it didn't answer, or it can be either
    }
    // What Accessibility says of it.
    struct Found: Equatable, Sendable {
        var path: [String] = [] // the roles, from what lies there up to its window
        var inside: [String] = [] // ...and of what lies there in the first of them (a toolbar's search field answers as a plain group)
        var on = true // the control isn't switched off (no answer counts as on)
        var single = false // a tab with no other beside it: that one takes its window along
        var icon = false // the document's icon in the title
        var isTitle = false // the title itself
        var title = false // the window shows its title
        var toolbar = false // it has a toolbar
        var below = false // lower than its title bar goes
    }
    private let lock = NSCondition()
    private var under: Under?
    func set(_ u: Under) { lock.lock(); if under == nil { under = u }; lock.broadcast(); lock.unlock() }
    // Its answer (nil: none within that time).
    func answer(within seconds: Double) -> Under? {
        lock.lock()
        defer { lock.unlock() }
        let end = Date(timeIntervalSinceNow: seconds)
        while under == nil, seconds > 0, lock.wait(until: end) {}
        return under
    }

    static let pulled: Set<String> = ["AXSlider", "AXValueIndicator", "AXScrollBar", "AXTextField", "AXComboBox", "AXPopUpButton", "AXMenuButton", "AXMenu", "AXMenuItem",
                                      "AXMenuBarItem", "AXRadioButton", "AXIncrementor", "AXDateTimeArea", "AXDateField", "AXTimeField", "AXColorWell", "AXSplitter", "AXHandle", "AXGrowArea",
                                      "AXRuler", "AXRulerMarker", "AXLevelIndicator"]
    static let pressed: Set<String> = ["AXButton", "AXCheckBox", "AXLink", "AXDisclosureTriangle"]
    static let grounds: Set<String> = ["AXWindow", "AXToolbar", "AXGroup", "AXSplitGroup", "AXStaticText", "AXImage", "AXProgressIndicator", "AXUnknown", "AXLayoutArea", "AXLayoutItem", "AXHeading"]

    // An app that draws its title bar itself says nothing of what's in it: a bare window, for its tabs and for what's empty
    // beside them (Firefox, by its source). Such a one has neither a toolbar of macOS's nor a title of its own there: each
    // pull is tried, and nothing learned from it.
    static func read(_ f: Found) -> Under {
        if f.icon { return .control }
        if f.path.contains(where: pulled.contains) || f.inside.contains(where: pulled.contains) { return f.on && !f.single ? .control : .unknown }
        if f.below { return .content }
        if (f.path + f.inside).contains(where: pressed.contains) { return .button }
        let bar = f.path.contains("AXToolbar")
        // (A list or a page that goes on under a toolbar answers for the toolbar's empty part over it.)
        guard f.path.last == "AXWindow", bar || f.toolbar || f.title, f.toolbar || f.path.allSatisfy(grounds.contains) else { return .unknown }
        let sure = f.isTitle || f.inside.isEmpty && (f.path == ["AXToolbar", "AXWindow"] || f.path == ["AXWindow"] && f.title)
        return .ground((f.path + (f.inside.isEmpty ? [] : [">"] + f.inside)).joined(separator: "<"), sure: sure)
    }
}

// When an app answered something it was asked, on its own main thread: it's past what came before.
nonisolated final class AppAnswer: @unchecked Sendable {
    private let lock = NSLock()
    private var time: Double?
    var at: Double? { lock.lock(); defer { lock.unlock() }; return time }
    func came(_ t: Double) { lock.lock(); time = t; lock.unlock() }
}

// What pulls have moved each app's window so far, by its bundle: where in its title bar (the roles there; this run's only,
// an update can put something else there), its background (`body`), and whether it goes late (`late`): those two kept.
nonisolated final class WindowHabits: @unchecked Sendable {
    static let body = "body", late = "late", key = "MarginWindowHabits"
    private static let kept: Set<String> = [body, late]
    private let lock = NSLock()
    private var known: [String: Set<String>]
    var saved: (@Sendable ([String: [String]]) -> Void)?
    init(_ before: [String: [String]] = [:]) { known = before.mapValues { Set($0).intersection(Self.kept) } }
    func has(_ app: String, _ what: String) -> Bool { lock.lock(); defer { lock.unlock() }; return known[app]?.contains(what) == true }
    func learn(_ app: String, _ what: String) {
        guard !app.isEmpty else { return }
        lock.lock()
        // (A few places at most for any app: one that names each anew never fills it.)
        let new = known[app, default: []].count < 24 && known[app, default: []].insert(what).inserted
        let all = known.mapValues { $0.intersection(Self.kept).sorted() }.filter { !$0.value.isEmpty }
        lock.unlock()
        if new, Self.kept.contains(what) { saved?(all) }
    }
}

// One press in a hosted window, and what its pull may do.
nonisolated struct StayPut {
    enum State: Equatable { case open, free, held }
    let pid: pid_t, window: Int, app: String
    let press: CGPoint
    let bar: Bool // in the window's title bar, or high enough for it (`look` says so)
    let command: Bool // ⌘ held: a toolbar's items are moved about that way
    let at: Double
    var origin: CGRect // where the window is to stay
    var frame: CGRect // ...as Margin had it at the press
    var look: GroundLook?
    var state = State.open
    var sizes = false // at a corner or an edge that sizes the window: held from the first point on
    var step = CGPoint.zero, rung = 0 // what of the pull goes on while it's tried, and which of `steps` that is
    var tried = 0.0, looked = 0.0
    var answer: AppAnswer? // its app's, asked with the first step
    var under: GroundLook.Under?
    var inBar: Bool { bar && under != .content }

    // Its window moves by a point or two at a pull of 2 pt, and by none at a smaller one.
    static let steps: [CGFloat] = [2, 5, 9, 14]
    static let every = 0.008 // looked at again at most this often
    static let look = 0.025 // the longest the pointer waits for `look`
    static let busy = 1.2 // an app that doesn't answer in that time: its pull goes on all the same
    static let top: CGFloat = 100 // no title bar goes lower (macOS's tallest, a settings window's: 88)

    // How long the first step is given to move the window.
    // (A place in a title bar that may be its own, and one an app hasn't said a word of yet, get longer: a busy app's moved
    // 95 pt, 0.2 s late, once let through at 0.15 s: Maps as it opened, 2026-12-23.)
    func wait(_ habits: WindowHabits) -> Double {
        let late = habits.has(app, WindowHabits.late)
        guard rung == 0 else { return late ? 0.1 : 0.04 }
        guard inBar else { return habits.has(app, WindowHabits.body) ? late ? 0.15 : 0.08 : 0.018 }
        if case .ground = under { return 0.3 }
        if under == nil, look != nil { return 0.3 }
        return late ? 0.15 : 0.06
    }
    // Whether the first step has had its time: the app past it, and that long gone.
    func over(_ t: Double, _ habits: WindowHabits) -> Bool {
        guard t - tried >= wait(habits) else { return false }
        guard let answer else { return true }
        return answer.at.map { t - $0 >= 0.016 } ?? (t - tried >= Self.busy)
    }
    // `most` of a pull, along the way it goes the most.
    static func step(_ by: CGPoint, _ most: CGFloat) -> CGPoint {
        abs(by.x) >= abs(by.y) ? CGPoint(x: max(-most, min(most, by.x)), y: 0) : CGPoint(x: 0, y: max(-most, min(most, by.y)))
    }
    // Whether a press there sizes the window: 9 pt from both edges of a corner did on 27.3, 11 didn't; an edge by itself
    // only right at it (`edges`: not minded where a page reaches to it, whose scroll bar is there).
    static func sizes(_ p: CGPoint, _ window: CGRect, edges: Bool = true) -> Bool {
        let x = min(p.x - window.minX, window.maxX - p.x), y = min(p.y - window.minY, window.maxY - p.y)
        return edges && min(x, y) < 4 || max(x, y) < 11
    }
    // Whether it draws with a web engine of its own (Chromium's data file in one of its frameworks: Electron's apps, Chrome,
    // ChatGPT, Arc). Asked what lies at a press, such an app makes its whole page readable to Accessibility from then on.
    static func isWeb(_ app: URL?) -> Bool {
        guard let folder = app?.appending(path: "Contents/Frameworks"), let all = try? FileManager.default.contentsOfDirectory(atPath: folder.path) else { return false }
        return all.contains { $0.hasSuffix(".framework") && FileManager.default.fileExists(atPath: folder.path + "/" + $0 + "/Resources/icudtl.dat") }
    }
    // Whether macOS does anything at a double click in a title bar (Desktop & Dock's setting).
    static func zooms() -> Bool { UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") != "None" }
    static func moved(_ now: CGRect?, from: CGRect) -> Bool {
        guard let now else { return false } // (closed meanwhile)
        return abs(now.minX - from.minX) >= 0.5 || abs(now.minY - from.minY) >= 0.5 || abs(now.width - from.width) >= 0.5 || abs(now.height - from.height) >= 0.5
    }
}
