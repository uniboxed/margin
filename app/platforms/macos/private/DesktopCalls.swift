// macOS's Desktops as far as Margin needs them: which there are, one of its own made, shown and taken away (OwnDesktop.swift),
// and where Mission Control has that one's name (DesktopName.swift).
//
// macOS has no call that makes one (27.3: a Space made by SLSSpaceCreate is never among the display's). Mission Control's own
// + does: pressed through Accessibility (its tree is WindowManager's, `mc.spaces.add`), then the new Desktop's button, Mission
// Control opened for it by the notification its key sends. On 27.3 (2026-12-23, a busy Mac): its windows are there 230 to 330 ms
// after the ask, its row with them or a moment later; one press makes one Desktop, listed 12 to 20 ms after; asked to close,
// its row is gone within 140 ms, its windows after 450.
//
// Everything here waits: it's asked from a queue of its own, never the main thread.
import AppKit
import ApplicationServices

nonisolated final class DesktopCalls: @unchecked Sendable {
    struct Space: Equatable { let id: UInt64, isDesktop: Bool, uuid: String }
    struct Display: Equatable {
        let name: String, current: UInt64, spaces: [Space]
        var desktops: [Space] { spaces.filter(\.isDesktop) }
        func has(_ space: UInt64) -> Bool { space != 0 && spaces.contains { $0.id == space } }
        // The Desktop to go back to from `at`: the one the person was on last while it's there, else the one beside `at`, the one
        // before it first. Never one of `own`, Margin's.
        func home(last: UInt64, beside at: UInt64, own: Set<UInt64>) -> UInt64? {
            func fits(_ s: Space) -> Bool { s.isDesktop && !own.contains(s.id) }
            if spaces.contains(where: { $0.id == last && fits($0) }) { return last }
            let i = spaces.firstIndex { $0.id == at } ?? 0
            return (spaces[..<i].last(where: fits) ?? spaces[i...].first(where: fits))?.id
        }
    }
    private typealias Displays = @convention(c) (Int32) -> Unmanaged<CFArray>?
    private typealias SpacesOf = @convention(c) (Int32, Int32, CFArray) -> Unmanaged<CFArray>?
    private typealias Move = @convention(c) (Int32, UInt64, CFString, UInt32) -> Int32
    private typealias Notify = @convention(c) (CFString, Int32) -> Int32
    private typealias Assign = @convention(c) (Int32, pid_t, UInt64) -> Int32
    private typealias Send = @convention(c) (Int32, CFArray, UInt64) -> Void
    private let connection: Int32, copyDisplays: Displays, spacesOf: SpacesOf?, move: Move?, assign: Assign?, send: Send?, notify: Notify

    // (From macOS 27 on: before it Mission Control's row is the Dock's, and Margin hosts no app.)
    init?() {
        guard HostDestination.hostsAppsHere, !PrivateCalls.inTests, !PublicOnly.lost.contains(.spaces),
              let sky = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY),
              let services = dlopen("/System/Library/Frameworks/ApplicationServices.framework/Frameworks/HIServices.framework/HIServices", RTLD_LAZY),
              let main = privateSymbol("SLSMainConnectionID", in: sky), let displays = privateSymbol("SLSCopyManagedDisplaySpaces", in: sky), let asks = privateSymbol("CoreDockSendNotification", in: services) else { return nil }
        connection = unsafeBitCast(main, to: (@convention(c) () -> Int32).self)()
        copyDisplays = unsafeBitCast(displays, to: Displays.self)
        spacesOf = privateSymbol("SLSCopySpacesForWindows", in: sky).map { unsafeBitCast($0, to: SpacesOf.self) }
        move = privateSymbol("SLSMoveManagedSpaceToDisplayIndex", in: sky).map { unsafeBitCast($0, to: Move.self) }
        assign = privateSymbol("SLSProcessAssignToSpace", in: sky).map { unsafeBitCast($0, to: Assign.self) }
        send = privateSymbol("SLSMoveWindowsToManagedSpace", in: sky).map { unsafeBitCast($0, to: Send.self) }
        notify = unsafeBitCast(asks, to: Notify.self)
    }
    // Margin's own windows on that Space from now on, the ones ordered in later too (0: on the one shown, as usual, and what's
    // open stays where it is).
    func keep(on space: UInt64) { _ = assign?(connection, getpid(), space) }
    // Some of them alone, each on its own Desktop. (Only one's own: of another app's windows macOS moves none, but its process
    // with all of them, 27.3. There they stay, ordered out and in again too, till all of Margin's are kept on one.)
    var sends: Bool { send != nil && spacesOf != nil }
    func put(_ windows: [Int], on space: UInt64) {
        guard let send, space != 0 else { return }
        let away = windows.filter { $0 > 0 && !spaces(of: $0).elementsEqual([space]) }
        if !away.isEmpty { send(connection, away.map { NSNumber(value: $0) } as CFArray, space) }
    }
    func spaces(of window: Int) -> [UInt64] {
        (spacesOf?(connection, 7, [NSNumber(value: window)] as CFArray)?.takeRetainedValue() as? [NSNumber])?.map(\.uint64Value) ?? []
    }

    // Whether Margin may press Mission Control's buttons. (From 27.3 a person can allow it for some apps only: Apple's own check,
    // by its key's text, for an Xcode before that. Its answer holds for now only.)
    static var allowed: Bool {
        guard SafariAX.trusted else { return false }
        guard #available(macOS 27.3, *) else { return true }
        return AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionTargetBundleIdentifier": "com.apple.WindowManager"] as CFDictionary)
    }
    static var now: Double { ProcessInfo.processInfo.systemUptime }

    // ---- which there are ----

    // Each display's Spaces, in their order. (With "Displays have separate Spaces" off all of them share one set.)
    func displays() -> [Display] {
        ((copyDisplays(connection)?.takeRetainedValue() as? [[String: Any]]) ?? []).compactMap { d in
            guard let name = d["Display Identifier"] as? String, let now = (d["Current Space"] as? [String: Any])?["id64"] as? UInt64,
                  let list = d["Spaces"] as? [[String: Any]], !list.isEmpty else { return nil }
            return Display(name: name, current: now, spaces: list.map { Space(id: $0["id64"] as? UInt64 ?? 0, isDesktop: $0["type"] as? Int == 0, uuid: $0["uuid"] as? String ?? "") })
        }
    }
    func display(_ id: CGDirectDisplayID) -> Display? {
        let all = displays(), name = Self.name(id)
        return all.first { $0.name == name } ?? (all.count == 1 ? all[0] : nil)
    }
    // The display a Space is on, wherever that is by now.
    func find(_ fits: (Space) -> Bool) -> (display: Display, on: CGDirectDisplayID)? {
        displays().first { $0.spaces.contains(where: fits) }.map { ($0, Self.number($0.name)) }
    }
    private static func name(_ id: CGDirectDisplayID) -> String? {
        guard let uuid = CGDisplayCreateUUIDFromDisplayID(id)?.takeRetainedValue() else { return nil }
        return CFUUIDCreateString(nil, uuid) as String?
    }
    private static func number(_ name: String) -> CGDirectDisplayID {
        var ids = [CGDirectDisplayID](repeating: 0, count: 16), count: UInt32 = 0
        guard CGGetActiveDisplayList(16, &ids, &count) == .success else { return CGMainDisplayID() }
        return ids.prefix(Int(count)).first { Self.name($0) == name } ?? CGMainDisplayID()
    }
    // Whether the person has it for their own by now: a window of another app's on that Desktop alone. `ours`: Margin and what it
    // holds. `awake`: not a hidden app's alone.
    func isUsed(_ space: UInt64, but ours: Set<pid_t>, awake: Bool = false) -> Bool {
        guard spacesOf != nil else { return true }
        return ((CGWindowListCopyWindowInfo([.excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []).contains { w in
            guard w[kCGWindowLayer as String] as? Int == 0, (w[kCGWindowAlpha as String] as? Double ?? 1) > 0, let n = w[kCGWindowNumber as String] as? Int,
                  let pid = w[kCGWindowOwnerPID as String] as? pid_t, pid != getpid(), !ours.contains(pid), w[kCGWindowOwnerName as String] as? String != "WindowManager",
                  let b = (w[kCGWindowBounds as String] as? NSDictionary).flatMap({ CGRect(dictionaryRepresentation: $0 as CFDictionary) }), b.width >= 100, b.height >= 60, !awake || NSRunningApplication(processIdentifier: pid)?.isHidden != true else { return false }
            return spaces(of: n) == [space]
        }
    }
    // ...and whether one is to be seen on the Space shown.
    static func isUsedNow(on display: CGDirectDisplayID, but ours: Set<pid_t>) -> Bool {
        let frame = CGDisplayBounds(display)
        return ((CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []).contains { w in
            guard w[kCGWindowLayer as String] as? Int == 0, (w[kCGWindowAlpha as String] as? Double ?? 1) > 0, let pid = w[kCGWindowOwnerPID as String] as? pid_t, pid != getpid(), !ours.contains(pid),
                  w[kCGWindowOwnerName as String] as? String != "WindowManager", let b = (w[kCGWindowBounds as String] as? NSDictionary).flatMap({ CGRect(dictionaryRepresentation: $0 as CFDictionary) }) else { return false }
            return b.width >= 100 && b.height >= 60 && b.intersects(frame)
        }
    }
    func put(_ space: UInt64, after other: UInt64, on id: CGDirectDisplayID) {
        guard let move, let d = display(id), let from = d.spaces.firstIndex(where: { $0.id == space }), let to = d.spaces.firstIndex(where: { $0.id == other }) else { return }
        let at = from < to ? to : to + 1 // (its place once it's out of its old one)
        if at != from { _ = move(connection, space, d.name as CFString, UInt32(at)) }
    }

    // ---- Mission Control ----

    // (A limit on every element: it holds for that one alone, and one asked of a WindowManager that hangs waits six seconds.)
    private static func limited(_ e: AXUIElement) -> AXUIElement { AXUIElementSetMessagingTimeout(e, 0.25); return e }
    private static func attribute(_ e: AXUIElement, _ name: String) -> AnyObject? { var v: AnyObject?; return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil }
    private static func children(_ e: AXUIElement) -> [AXUIElement] { ((attribute(e, kAXChildrenAttribute) as? [AXUIElement]) ?? []).map(limited) }
    private static func named(_ name: String, in e: AXUIElement) -> [AXUIElement] { children(e).filter { attribute($0, kAXIdentifierAttribute) as? String == name } }
    // Its row of Spaces for one display (nil: not there yet). `one`: there's one set of Spaces, and so one row, whichever
    // display's it says it is. (Else a lone one can be another display's, this one's not there yet.)
    private static func row(_ id: CGDirectDisplayID, one: Bool) -> AXUIElement? {
        guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.WindowManager").first else { return nil }
        let all = named("mc.display", in: limited(axApp(app.processIdentifier)))
        return (all.first { (attribute($0, "AXDisplayID") as? NSNumber)?.uint32Value == id } ?? (one && all.count == 1 ? all[0] : nil)).flatMap { named("mc.spaces", in: $0).first }
    }
    private static func list(_ id: CGDirectDisplayID, one: Bool) -> AXUIElement? { row(id, one: one).flatMap { named("mc.spaces.list", in: $0).first } }
    // A Space's button: by its place, both lists as long. And the list it's in.
    private func button(_ space: UInt64, on id: CGDirectDisplayID) -> (list: AXUIElement, item: AXUIElement)? {
        let all = displays(), one = all.count == 1, name = Self.name(id)
        guard let d = all.first(where: { $0.name == name }) ?? (one ? all.first : nil), let i = d.spaces.firstIndex(where: { $0.id == space }), let list = Self.list(id, one: one) else { return nil }
        let items = Self.children(list)
        return items.count == d.spaces.count ? (list, items[i]) : nil
    }
    // Its own windows on the screen: open, or on its way.
    static var isOpen: Bool {
        ((CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]]) ?? []).contains {
            ($0[kCGWindowOwnerName as String] as? String) == "WindowManager" && [14, 19].contains($0[kCGWindowLayer as String] as? Int ?? 0)
        }
    }

    // One thing asked of it: how long that may take, and whether it's still wanted. From two threads.
    final class Work: @unchecked Sendable {
        private enum State { case waiting, asked, done, off }
        private let lock = NSLock(), ends: Double
        private var state = State.waiting
        private(set) var said: [String] = [] // how it went, for the log (the queue's, read once it's over)
        fileprivate(set) var hung = false // nothing asked, the Dock doesn't answer (as `said`)
        private let began = DesktopCalls.now
        init(_ seconds: Double) { ends = DesktopCalls.now + seconds }
        private var opened = false
        private func goes(_ from: State, _ to: State) -> Bool {
            lock.lock()
            defer { lock.unlock() }
            guard state == from else { return false }
            state = to
            if to == .asked { opened = true }
            return true
        }
        func starts() -> Bool { goes(.waiting, .asked) }
        var wasAsked: Bool { lock.lock(); defer { lock.unlock() }; return opened }
        // What was asked for has come about. False: too late, nobody waits for it any more.
        func done() -> Bool { goes(.asked, .done) }
        func callOff() { if !goes(.waiting, .off) { _ = goes(.asked, .off) } }
        var isOver: Bool {
            lock.lock()
            defer { lock.unlock() }
            return state == .off || DesktopCalls.now > ends
        }
        func say(_ what: String) { said.append("\(what) \(Int((DesktopCalls.now - began) * 1000))") }
    }
    private static func wait(_ seconds: Double, _ work: Work? = nil, until so: () -> Bool) -> Bool {
        let t0 = now
        while !so() {
            if now - t0 > seconds || work?.isOver == true { return false }
            usleep(3000)
        }
        return true
    }
    private static var dockAnswers: Bool {
        guard let dock = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.dock").first else { return false }
        var v: AnyObject?
        return AXUIElementCopyAttributeValue(limited(axApp(dock.processIdentifier)), kAXRoleAttribute as CFString, &v) != .cannotComplete
    }
    private func toggle() { _ = notify("com.apple.expose.awake" as CFString, 0) } // (opens it, and closes it when it's open)

    // Opened, its row there. (Not taken while macOS is still on its way to another Space: asked again, but only while nothing of
    // it is to be seen, for the same ask closes it. A busy Mac took 0.33 s to show the first of it.)
    private func open(_ id: CGDirectDisplayID, _ work: Work) -> Bool {
        let t0 = Self.now, one = displays().count == 1
        var asked = -1.0
        while Self.now - t0 < 1.8, !work.isOver {
            if Self.isOpen {
                if Self.list(id, one: one) != nil { work.say("open"); return true }
            } else if Self.now - asked > 0.45 { toggle(); asked = Self.now }
            usleep(3000)
        }
        work.say("not open")
        _ = Self.wait(0.3) { Self.isOpen } // (one that comes late is closed all the same)
        return false
    }
    // Closed again. `byItself`: a Desktop was picked in it. (Its row goes at once when it takes the ask, its windows half a second
    // after: asked again only while both are still there, or that would open it anew.)
    private func close(_ id: CGDirectDisplayID, byItself: Bool, _ work: Work) {
        if byItself, Self.wait(1.2, until: { !Self.isOpen }) { return }
        let one = displays().count == 1
        for _ in 0..<3 where Self.isOpen {
            let had = Self.row(id, one: one) != nil
            toggle()
            if Self.wait(0.7, until: { !Self.isOpen || had && Self.row(id, one: one) == nil }) { break }
        }
        if !Self.wait(1.2, until: { !Self.isOpen }) { work.say("still open") }
    }
    // That Space's button pressed until `came`. (One that did nothing is pressed again; one that didn't answer may have.)
    private func press(_ space: UInt64, _ action: String, on id: CGDirectDisplayID, within seconds: Double, _ work: Work?, until came: () -> Bool) -> Bool {
        var pressed = -1.0
        return Self.wait(seconds, work) {
            if came() { return true }
            if Self.now - pressed > 0.35, let its = button(space, on: id) {
                let answer = AXUIElementPerformAction(its.item, action as CFString)
                if answer == .success || answer == .cannotComplete { pressed = Self.now }
            }
            return false
        }
    }
    private func go(to space: UInt64, on id: CGDirectDisplayID, _ work: Work?) -> Bool {
        press(space, kAXPressAction, on: id, within: 1, work) { self.display(id)?.current == space }
    }
    private func isGone(_ space: UInt64) -> Bool { let all = displays(); return !all.isEmpty && !all.contains { $0.has(space) } }
    private func remove(_ space: UInt64, on id: CGDirectDisplayID, _ work: Work?) -> Bool {
        press(space, "AXRemoveDesktop", on: id, within: 0.7, work) { self.isGone(space) }
    }

    // `home`: where the display goes should the Desktop shown not be let go as it is. `send`: from another display to this one.
    enum Goal { case make, show(UInt64), remove(UInt64, home: UInt64), send(UInt64) }

    // `made`: the new Desktop, as soon as there is one and before it's shown. `reached`: as soon as it's so, the Space it's about (nil: it
    // didn't come to that in time). Returns once Mission Control is gone again, and with it what was made for nothing. `also`: more
    // Desktops of Margin's to be gone, before that; `gone`: each that is.
    func ask(_ goal: Goal, on id: CGDirectDisplayID, _ work: Work, also: [UInt64] = [], gone: (UInt64) -> Void = { _ in }, made: (Space) -> Void, reached: (UInt64?) -> Void) {
        if case .send(let space) = goal { return send(space, to: id, work, reached: reached) }
        // (The person's in it, or just leaving it.)
        guard Self.wait(1.5, work, until: { !Self.isOpen }) else { work.say("not asked"); return reached(nil) }
        // (The Dock hung, as a display went: each ask waited in its line, and all of them came once it went on, Mission Control
        // left open by the last, 2026-12-24.)
        guard Self.wait(0.8, work, until: { Self.dockAnswers }) else { work.say("the Dock hangs"); work.hung = true; return reached(nil) }
        guard let before = display(id), work.starts() else { work.say("not asked"); return reached(nil) }
        guard open(id, work) else { close(id, byItself: false, work); return reached(nil) }
        for s in also where before.has(s) && s != before.current && remove(s, on: id, work) { gone(s) }
        switch goal {
        case .make: make(display(id) ?? before, on: id, work, made: made, reached: reached)
        case .show(let space):
            let there = go(to: space, on: id, work)
            reached(there && work.done() ? space : nil)
            close(id, byItself: there, work)
        case .remove(let space, let home):
            // (A display's only Desktop has nothing to press.)
            guard before.desktops.count > 1 || !before.has(space) else { reached(nil); return close(id, byItself: false, work) }
            if remove(space, on: id, work) {
                reached(work.done() ? space : nil)
                return close(id, byItself: false, work)
            }
            // (The one shown: macOS may want the display elsewhere first.)
            work.say("not taken")
            let there = home != 0 && go(to: home, on: id, work)
            close(id, byItself: there, work)
            let gone = there && !work.isOver && open(id, work) && remove(space, on: id, work)
            reached(gone && work.done() ? space : nil)
            if there { close(id, byItself: false, work) }
        case .send: break // (above)
        }
    }
    // Moved to that display and shown there, the person in Mission Control: pressed in there if its row has it by then, else
    // once that's closed and open again. (The display it was on goes to another Desktop of its own by itself. Not moved: all stays as
    // it is, Mission Control open.)
    private func send(_ space: UInt64, to id: CGDirectDisplayID, _ work: Work, reached: (UInt64?) -> Void) {
        func has() -> Bool { display(id)?.has(space) == true }
        func isShown() -> Bool { display(id)?.current == space }
        guard let move, displays().count > 1, let d = display(id), work.starts() else { work.say("not asked"); return reached(nil) }
        if !has() { _ = move(connection, space, d.name as CFString, UInt32(d.spaces.count)) }
        guard Self.wait(0.6, work, until: has) else { work.say("not moved"); return reached(nil) }
        work.say("moved")
        var there = Self.isOpen && press(space, kAXPressAction, on: id, within: 0.6, work, until: isShown)
        if !there {
            close(id, byItself: false, work)
            there = isShown() || open(id, work) && go(to: space, on: id, work)
        }
        work.say(there ? "shown" : "not shown")
        reached(there && work.done() ? space : nil)
        close(id, byItself: there, work)
    }
    private func make(_ before: Display, on id: CGDirectDisplayID, _ work: Work, made: (Space) -> Void, reached: (UInt64?) -> Void) {
        let all = displays(), one = all.count == 1, names = Set(all.map(\.name)), known = Set(all.flatMap(\.spaces).map(\.id))
        func new() -> [Space] { display(id)?.desktops.filter { !known.contains($0.id) } ?? [] }
        // (Both lists as long before anything's pressed: else the new one's button couldn't be told, to go there or to remove it.)
        guard Self.wait(0.5, work, until: { Self.list(id, one: one).map { Self.children($0).count } == before.spaces.count }) else {
            work.say("another row")
            reached(nil)
            return close(id, byItself: false, work)
        }
        var presses = 0, plus: AXUIElement?
        let t0 = Self.now
        while new().isEmpty, presses < 8, Self.now - t0 < 1.6, !work.isOver {
            // (Looked up each time. None: closed by then, or as many Desktops as macOS has room for.)
            _ = Self.wait(0.4, work) { plus = Self.row(id, one: one).flatMap { Self.named("mc.spaces.add", in: $0).first }; return plus != nil }
            guard let add = plus else { break }
            presses += 1
            let answer = AXUIElementPerformAction(add, kAXPressAction as CFString)
            // (Taken, it's there within 20 ms, on a busy Mac too: given far longer, or a slow one would end up with two.)
            _ = Self.wait(answer == .success || answer == .cannotComplete ? 0.4 : 0.08, until: { !new().isEmpty })
        }
        // (A display that came or went meanwhile brings Desktops of the person's with it: then none is taken for Margin's.)
        let its = Set(displays().map(\.name)) == names ? new().first : nil
        work.say("\(presses) pressed, \(its == nil ? "none" : "made")")
        guard let its else { reached(nil); return close(id, byItself: false, work) }
        made(its)
        let there = go(to: its.id, on: id, work), good = there && work.done()
        work.say(there ? "shown" : "not shown")
        reached(good ? its.id : nil)
        let gone = !there && remove(its.id, on: id, nil)
        close(id, byItself: there, work)
        // (More than one after all, or one that came too late: away again. Never more than were asked for.)
        let left = new().filter { !good || $0.id != its.id }.prefix(presses - (good || gone ? 1 : 0))
        guard !left.isEmpty, Set(displays().map(\.name)) == names else { return }
        let again = Work(1.5)
        work.say("\(left.count) too many")
        if again.starts(), open(id, again) { for s in left { _ = remove(s.id, on: id, again) } }
        close(id, byItself: false, again)
    }

    // ---- a Space's name in it ----

    // Where Mission Control has a Space's name: its middle (points from the main display's top left), how wide its picture
    // is, and whether the row is opened (pictures, the names under them) or closed (names alone).
    struct Plate: Equatable {
        let name: String, middle: CGPoint, room: CGFloat, opened: Bool, top: CGFloat, row: CGFloat
        let lit: Bool // it's the Desktop shown's: on a light pill in a closed row
        let aside: CGFloat // an opened row has the button for another Desktop at its end, and its pictures are that much further to the left: they go back to the middle as it closes
        // From the frames Accessibility gives for the row and the button in it. (On 27.3 a button's place is its middle's,
        // not its top left corner's: its frame then goes past the row's foot, which it never does.)
        init?(name: String, row: CGRect, button: CGRect, lit: Bool = false, ends: (first: CGRect, last: CGRect)? = nil) {
            guard !name.isEmpty, row.height > 20, button.width > 40, button.height > 40 else { return nil }
            let middles = button.maxY > row.maxY + 1
            let foot = middles ? button.midY : button.maxY, x = middles ? button.minX : button.midX
            guard foot <= row.maxY + 1, foot > row.minY + 20, x > row.minX, x < row.maxX else { return nil }
            (self.name, middle, room, opened) = (name, CGPoint(x: x, y: foot - 11.7), button.width, row.height > button.height)
            (top, self.row, self.lit) = (row.minY, row.height, lit)
            // (More of them than there's room for: they fill it, whatever happens.)
            let off = ends.map { row.midX - (middles ? $0.first.minX + $0.last.minX : $0.first.midX + $0.last.midX) / 2 } ?? 0
            aside = opened && off > 0 && ends.map { $0.last.midX - $0.first.midX < row.width - 3 * button.width } == true ? off : 0
        }
        // A closed row's, kept: the same place whichever Desktop is shown.
        init?(kept: [String: Any], lit: Bool) {
            guard let name = kept["name"] as? String, !name.isEmpty, let v = kept["at"] as? [Double], v.count == 5, v.allSatisfy(\.isFinite), v[2] > 40, v[4] > 20 else { return nil }
            (self.name, middle, room, opened, top, row, self.lit, aside) = (name, CGPoint(x: v[0], y: v[1]), v[2], false, v[3], v[4], lit, 0)
        }
        var kept: [String: Any]? { opened ? nil : ["name": name, "at": [middle.x, middle.y, room, top, row].map(Double.init)] }
        // How the row draws its names, measured on 27.3: at 14 points in a closed one and 12 in an opened one, on this line.
        var size: CGFloat { opened ? 12 : 14 }
        var baseline: CGFloat { middle.y + (opened ? 4.6 : 6.1) }
        // What the name laid over it takes: the number's own width, and the height of its letters. (Its soft edges go on past it.)
        func cover(_ own: CGFloat, number: CGFloat) -> CGRect {
            let w = min((max(own, number) + 6).rounded(.up), room), top = (baseline - 0.85 * size).rounded(.down), foot = (baseline + 0.3 * size).rounded(.up)
            return CGRect(x: (middle.x - w / 2).rounded(), y: top, width: w, height: foot - top)
        }
        // macOS's pill round the shown one's number in a closed row (27.3: ten points past it on either side, 24 high).
        func pill(number: CGFloat) -> CGRect {
            let w = ((number + 20) * 2).rounded() / 2
            return CGRect(x: ((middle.x - w / 2) * 2).rounded() / 2, y: middle.y - 11.8, width: w, height: 24)
        }
        // A press there takes its button: its picture, and the name under it.
        func holds(_ p: CGPoint) -> Bool { abs(p.x - middle.x) <= room / 2 && p.y >= top && p.y <= middle.y + 12 }
        // The row comes down from over the display's top edge, and goes back up there: how far up it's then.
        var rise: CGFloat { row + 4 }
    }
    final class PlateReader: @unchecked Sendable { // (one queue's)
        private let calls: DesktopCalls, space: UInt64, display: CGDirectDisplayID
        private var at: (list: AXUIElement, item: AXUIElement)?, found = 0.0
        init(_ calls: DesktopCalls, _ space: UInt64, _ display: CGDirectDisplayID) { (self.calls, self.space, self.display) = (calls, space, display) }
        // (Looked up again four times a second: a Desktop made or moved meanwhile.)
        func read() -> Plate? {
            let now = DesktopCalls.now
            if at == nil || now - found > 0.25 { (at, found) = (calls.button(space, on: display), now) }
            guard let at, let row = DesktopCalls.frame(at.list), let button = DesktopCalls.frame(at.item) else { self.at = nil; return nil }
            let shown = (DesktopCalls.attribute(at.list, kAXSelectedChildrenAttribute) as? [AXUIElement])?.contains { CFEqual($0, at.item) } == true
            var ends: (first: CGRect, last: CGRect)?
            if row.height > button.height, let all = DesktopCalls.attribute(at.list, kAXChildrenAttribute) as? [AXUIElement],
               let first = all.first.flatMap(DesktopCalls.frame), let last = all.last.flatMap(DesktopCalls.frame) { ends = (first, last) }
            return Plate(name: DesktopCalls.attribute(at.item, kAXTitleAttribute) as? String ?? "", row: row, button: button, lit: shown, ends: ends)
        }
    }
    private static func frame(_ e: AXUIElement) -> CGRect? {
        var place = CGPoint.zero, size = CGSize.zero
        guard let p = attribute(e, kAXPositionAttribute), let s = attribute(e, kAXSizeAttribute), CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID(),
              AXValueGetValue(p as! AXValue, .cgPoint, &place), AXValueGetValue(s as! AXValue, .cgSize, &size) else { return nil }
        return CGRect(origin: place, size: size)
    }
}
