// Display 1 only. This is a test host, never part of Margin.app.
// The only other processes we can write to are direct children launched here.
import AppKit

enum Mode: String {
    case desktop = "--desktop", fullScreen = "--full-screen", regular = "--regular", regularEarly = "--regular-early"
    case joined = "--joined", release = "--joined-release", separate = "--joined-return", exchange = "--exchange"
    case early = "--early", sizeFirst = "--size-first", activeHost = "--active-host"
    case local = "--local", inset = "--inset-control"
    var nativePair: Bool { self == .joined || self == .release || self == .separate || self == .exchange }
    var beforeFirstWindow: Bool { !nativePair && self != .desktop && self != .fullScreen && self != .regular }
    var dockApp: Bool { self == .regular || self == .regularEarly }
    var needsFocus: Bool { !beforeFirstWindow || self == .activeHost }
}

struct Failure: Error, CustomStringConvertible {
    let description: String
    init(_ why: String) { description = why }
}
func require(_ value: Bool, _ why: @autoclosure () -> String) throws {
    if !value { throw Failure(why()) }
}
func now() -> Double { ProcessInfo.processInfo.systemUptime }
func rect(_ r: CGRect) -> String { "\(Int(r.minX)),\(Int(r.minY)) \(Int(r.width))x\(Int(r.height))" }
func near(_ a: CGRect, _ b: CGRect) -> Bool {
    max(abs(a.minX - b.minX), abs(a.minY - b.minY), abs(a.maxX - b.maxX), abs(a.maxY - b.maxY)) <= 1
}
@discardableResult func spin(_ seconds: Double, until done: () -> Bool = { false }) -> Bool {
    let end = now() + seconds
    repeat {
        if done() { return true }
        autoreleasepool {
            if let e = NSApp.nextEvent(matching: .any, until: Date(timeIntervalSinceNow: 0.002), inMode: .default, dequeue: true) {
                NSApp.sendEvent(e)
            }
            NSApp.updateWindows()
        }
    } while now() < end
    return done()
}

struct ScreenState: Equatable {
    let current: UInt64
    let spaces: [UInt64: Int]
    var owners: [UInt64: pid_t] = [:]
    static func read() -> [String: ScreenState] {
        guard let displays = copyDisplays(cid)?.takeRetainedValue() as? [[String: Any]] else { return [:] }
        var result = [String: ScreenState]()
        for d in displays {
            guard let name = d["Display Identifier"] as? String,
                  let cur = (d["Current Space"] as? [String: Any])?["id64"] as? UInt64,
                  let items = d["Spaces"] as? [[String: Any]] else { return [:] }
            var spaces = [UInt64: Int]()
            var owners = [UInt64: pid_t]()
            for item in items {
                guard let id = item["id64"] as? UInt64, id > 0, spaces[id] == nil,
                      let type = item["type"] as? Int else { return [:] }
                spaces[id] = type
                if type == 4 { owners[id] = item["pid"] as? pid_t }
            }
            guard spaces[cur] != nil, result[name] == nil else { return [:] }
            result[name] = ScreenState(current: cur, spaces: spaces, owners: owners)
        }
        return result
    }
    func matches(_ baseline: ScreenState, desktop: UInt64, added: UInt64?, owner: pid_t? = getpid()) -> Bool {
        var expected = baseline.spaces, expectedOwners = baseline.owners
        if let added {
            guard expected[added] == nil else { return false }
            expected[added] = 4
            expectedOwners[added] = owner
        }
        return current == (added ?? desktop) && expected == spaces && expectedOwners == owners
    }

    // The only temporary Space permitted during separation is the one
    // occupied by the outgoing child. Never adopt a pre-existing Space.
    func adding(_ id: UInt64, owner: pid_t) throws -> ScreenState {
        try require(id > 0 && spaces[id] == nil && owner > 0, "invalid additional Space")
        var types = spaces, pids = owners
        types[id] = 4
        pids[id] = owner
        return ScreenState(current: current, spaces: types, owners: pids)
    }
}

func appKit(_ r: CGRect) -> CGRect {
    CGRect(x: r.minX, y: mainDisplay().height - r.maxY, width: r.width, height: r.height)
}
func hit(_ point: CGPoint, below window: Int = 0) -> Int {
    NSWindow.windowNumber(at: CGPoint(x: point.x, y: mainDisplay().height - point.y), belowWindowWithWindowNumber: window)
}
func points(_ r: CGRect) -> [CGPoint] {
    let p = r.insetBy(dx: 16, dy: 16)
    return [CGPoint(x: r.midX, y: r.midY), CGPoint(x: p.minX, y: p.minY), CGPoint(x: p.maxX, y: p.minY),
            CGPoint(x: p.minX, y: p.maxY), CGPoint(x: p.maxX, y: p.maxY)]
}

func preflight(_ mode: Mode) throws {
    guard let sky else { throw Failure("missing window server library") }
    var required = ["SLSMainConnectionID", "SLSCopyManagedDisplaySpaces",
                    "SLSManagedDisplaySetCurrentSpace", "SLSCopySpacesForWindows"]
    if mode.needsFocus { required.append("SLSCopyActiveMenuBarDisplayIdentifier") }
    if mode.nativePair {
        required += ["SLSSpaceCopyTileSpaces", "SLSSpaceCopyValues", "SLSSpaceSetEdgeReservation",
                     "SLSSpaceSetInterTileSpacing", "SLSTileSpaceMoveSpacersForSize"]
        if mode == .exchange {
            required += ["SLSTransactionCreate", "SLSTransactionSpaceTileMoveToSpaceAtIndex", "SLSTransactionCommit"]
        }
    } else if mode != .desktop { required.append("SLSProcessAssignToSpace") }
    for symbol in required {
        try require(dlsym(sky, symbol) != nil, "missing \(symbol)")
    }
}
func assignChild(_ pid: pid_t, to space: UInt64) -> Int32 {
    let assign = fn("SLSProcessAssignToSpace", (@convention(c) (UInt32, pid_t, UInt64) -> Int32).self)
    return assign(UInt32(cid), pid, space)
}
@_silgen_name("_AXUIElementGetWindow")
private func number(_ element: AXUIElement, _ id: UnsafeMutablePointer<CGWindowID>) -> AXError

struct Guest {
    let child: Process
    let id: Int
    let ax: AXUIElement
    let original: CGRect
    var pid: pid_t { child.processIdentifier }
    func validate() throws {
        var n: CGWindowID = 0
        var owner: pid_t = 0
        try require(child.isRunning && AXUIElementGetPid(ax, &owner) == .success && owner == pid &&
                    number(ax, &n) == .success && n == id, "lost test window identity")
    }
    func frame() -> CGRect? {
        guard child.isRunning,
              let w = (CGWindowListCopyWindowInfo(.optionIncludingWindow, CGWindowID(id)) as? [[String: Any]])?.first,
              w["kCGWindowOwnerPID"] as? Int32 == pid, let b = w["kCGWindowBounds"] as? [String: Any] else { return nil }
        return CGRect(dictionaryRepresentation: b as CFDictionary)
    }
    func fit(_ target: CGRect, sizeFirst: Bool = false, locally: Bool = false) throws {
        try validate()
        try require(mainDisplay().contains(target) && frame().map { mainDisplay().contains($0) } == true,
                    "unreachable frame or guest left display 1")
        var origin = target.origin, size = target.size
        guard let p = AXValueCreate(.cgPoint, &origin), let s = AXValueCreate(.cgSize, &size) else { throw Failure("AX values") }
        let position = (kAXPositionAttribute, p), extent = (kAXSizeAttribute, s)
        let steps = sizeFirst ? [extent, position, extent] : [position, extent, position]
        if locally {
            guard let pipe = child.standardInput as? Pipe else { throw Failure("fixture disconnected") }
            let line = "\(target.minX) \(target.minY) \(target.width) \(target.height)\n"
            try pipe.fileHandleForWriting.write(contentsOf: Data(line.utf8))
        } else {
            for (k, v) in steps {
                let result = AXUIElementSetAttributeValue(ax, k as CFString, v)
                try require(result == .success, "AX refused \(k) \(result.rawValue)")
            }
        }
        let matches = spin(0.35) { frame().map { near($0, target) } == true }
        let actual = frame().map(rect) ?? "unknown"
        print("frame expected \(rect(target)), observed \(actual)")
        try require(matches, "frame mismatch")
    }
    func raise() throws {
        try validate()
        let status = AXUIElementPerformAction(ax, kAXRaiseAction as CFString)
        try require(status == .success, "AXRaise \(status.rawValue)")
        _ = AXUIElementSetAttributeValue(ax, kAXMainAttribute as CFString, kCFBooleanTrue)
    }
    func focus() throws {
        try validate()
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 0.25)
        let front = AXUIElementSetAttributeValue(app, kAXFrontmostAttribute as CFString, kCFBooleanTrue)
        try raise()
        let active = spin(0.45) {
            var focused: CFTypeRef?
            return AXUIElementCopyAttributeValue(app, kAXFocusedWindowAttribute as CFString, &focused) == .success &&
                focused.map { CFEqual($0, ax) } == true && NSWorkspace.shared.frontmostApplication?.processIdentifier == pid
        }
        try require(active, "test window did not receive focus, AXFrontmost \(front.rawValue)")
    }
    func move(to space: UInt64) throws {
        try validate()
        var value: CFTypeRef?
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 0.2)
        let list = windowsOf(pid, minSide: 1).filter { !$0.spaces.isEmpty }
        // AXWindows may omit the document while its desktop is inactive. Its
        // original AX reference must still map to this child and window, and
        // the server must show exactly this window in any managed Space.
        let status = AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &value)
        let elements = value as? [AXUIElement]
        print("exclusive launch: AX \(status.rawValue), list \(elements?.count ?? -1), managed windows \(list.count)")
        try require(status == .success && elements?.allSatisfy { CFEqual($0, ax) } == true && list.map(\.n) == [id] &&
                    space != 0 && frame() != nil && child.isRunning, "process not exclusive \(allOf(pid))")
        let start = now()
        let result = assignChild(pid, to: space)
        let moved = spin(0.75) { spacesOf(id) == [space] }
        print("process placement result \(result), verified \(moved), \(Int((now() - start) * 1000)) ms")
        try require(moved, "process placement ineffective")
    }
}

private var interrupted: sig_atomic_t = 0
func unlocked() -> Bool {
    guard let s = CGSessionCopyCurrentDictionary() as? [String: Any] else { return false }
    return s["CGSSessionScreenIsLocked"] as? Bool != true && CGDisplayIsAsleep(CGMainDisplayID()) == 0
}
final class Lab {
    let mode: Mode
    let base: [String: ScreenState]
    let primary: String
    let home: ScreenState
    let desktop: UInt64
    let display = CGMainDisplayID()
    let started = now()
    let location = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent()
    var children = [Process]()
    var windows = [NSWindow]()
    var moved = [Guest]()
    var logs = [pid_t: URL]()
    var full: UInt64?
    var shell: NSWindow?
    var nativeGuest: Guest?
    var pair: NativePair?
    var parked: (guest: Guest, space: UInt64, tile: UInt64)?
    var mayRestore = false
    let userInput = inputCount()

    static func inputCount() -> [UInt32] {
        [CGEventType.keyDown, .leftMouseDown, .rightMouseDown].map {
            CGEventSource.counterForEventType(.hidSystemState, eventType: $0)
        }
    }

    init(_ mode: Mode) throws {
        self.mode = mode
        let minWidth: CGFloat = mode == .desktop ? 2400 : 1500
        guard NSScreen.screensHaveSeparateSpaces || NSScreen.screens.count == 1,
              let s = NSScreen.screens.first, s.deviceDescription[.init("NSScreenNumber")] as? UInt32 == display,
              CGDisplayIsInMirrorSet(display) == 0, mainDisplay().width >= minWidth, mainDisplay().height >= 900,
              let uuid = CGDisplayCreateUUIDFromDisplayID(display)?.takeRetainedValue() else {
            throw Failure("need unmirrored display 1 with separate Spaces at least \(Int(minWidth)) x 900")
        }
        let key = CFUUIDCreateString(nil, uuid)! as String
        let snapshot = ScreenState.read()
        let name = snapshot.count == 1 && snapshot["Main"] != nil ? "Main" : key
        guard snapshot.count == NSScreen.screens.count, let one = snapshot[name],
              let desk = one.spaces[one.current] == 0 ? one.current : one.spaces.filter({ $0.value == 0 }).keys.min()
        else { throw Failure("ambiguous display or missing desktop") }
        primary = name
        base = snapshot
        home = one
        desktop = desk
        print("display 1 \(rect(mainDisplay())), \(s.maximumFramesPerSecond) Hz, \(one.spaces.count) Spaces, \(base.count - 1) other display(s)")
    }

    func checkedDisplay() throws -> ScreenState {
        try require(interrupted == 0 && now() - started < 30 && unlocked() && Lab.inputCount() == userInput,
                    "input, interruption, lock or timeout")
        let state = ScreenState.read()
        guard display == CGMainDisplayID(), state.count == base.count, let row = state[primary],
              base.allSatisfy({ $0.key == primary || state[$0.key] == $0.value }) else {
            throw Failure("display configuration changed")
        }
        return row
    }

    func safe() throws {
        let row = try checkedDisplay()
        var expected = home
        if let parked {
            try parked.guest.validate()
            try require(sole(parked.guest, in: parked.space, tile: parked.tile), "background tile changed")
            expected = try home.adding(parked.space, owner: parked.guest.pid)
        }
        // A native split has no single owner. Require both exact windows in
        // the expected order before accepting that change to the new Space.
        let owner = pair == nil ? (nativeGuest?.pid ?? getpid()) : nil
        try require(row.matches(expected, desktop: desktop, added: full, owner: owner),
                    "unexpected Space change on display 1")
        if let pair { try pair.verify() }
        if let full, let shell {
            try require(spacesOf(shell.windowNumber) == [full], "host left its full-screen Space")
        }
        try require(windows.allSatisfy { !$0.isVisible || mainDisplay().contains(appKit($0.frame)) }, "test panel left display 1")
    }

    func start() throws {
        try require(AXIsProcessTrusted() && unlocked() && base == ScreenState.read(), "need existing access, awake and unchanged displays")
        if mode.needsFocus {
            let focused = dispIdent(cid)?.takeRetainedValue() as String?
            try require(focused == primary || base.count == 1, "active menu bar is off display 1")
            guard let previous = NSWorkspace.shared.frontmostApplication else { throw Failure("unknown keyboard focus") }
            // Full-screen documents can have a separate 32-point title strip
            // above the screen. Confirm a document on the active display.
            let front = onScreen().first {
                $0.pid == previous.processIdentifier && $0.layer == 0 && $0.r.width > 400 && $0.r.height > 200
            }
            try require(front.map { mainDisplay().contains($0.r) } == true, "focus is off display 1 or unavailable")
        }
        mayRestore = true
        if home.current != desktop {
            setCurrent(cid, primary as CFString, desktop)
            try require(spin(1.5) { ScreenState.read()[primary]?.current == desktop }, "desktop not reached")
            spin(0.35)
        }
        try safe()
    }

    func launch(count: Int, into destination: UInt64? = nil) throws -> [Guest] {
        try safe()
        let p = Process()
        let bundle = mode == .exchange && !children.isEmpty ? "Other.app" : "Guest.app"
        p.executableURL = location.appendingPathComponent(bundle + "/Contents/MacOS/Chameleon")
        let log = location.appendingPathComponent("guest-\(UUID().uuidString).log")
        let pipe = Pipe()
        p.standardInput = pipe
        var options = destination == nil ? ["-ChameleonRestore", "\(count):normal:code"] : ["--wait-for-placement"]
        if mode == .local { options.append("--resize-locally") }
        p.arguments = options + ["-ChameleonLog", log.path,
                       "-ApplePersistenceIgnoreState", "YES", "-NSQuitAlwaysKeepsWindows", "NO"]
        try p.run()
        children.append(p)
        let pid = p.processIdentifier
        logs[pid] = log
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 0.2)
        if let destination {
            let ready = spin(2) { (try? String(contentsOf: log, encoding: .utf8))?.contains("waiting for placement") == true }
            try safe()
            try require(ready && destination == full && p.isRunning && windowsOf(pid).allSatisfy { $0.spaces.isEmpty },
                        "test launch already has windows")
            let result = assignChild(pid, to: destination)
            print("assignment before window creation, status \(result)")
            try require(result == 0 && p.isRunning, "launch assignment refused")
            try pipe.fileHandleForWriting.write(contentsOf: Data("placed\n".utf8))
        }
        let expected = destination ?? desktop
        var guests = [Guest]()
        let ready = spin(3) {
            guard p.isRunning else { return true }
            var value: CFTypeRef?
            guard AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &value) == .success,
                  let elements = value as? [AXUIElement], elements.count == count else { return false }
            let visible = windowsOf(pid)
            guests = elements.compactMap { ax in
                var n: CGWindowID = 0
                guard number(ax, &n) == .success, let w = visible.first(where: { $0.n == n && $0.on && $0.spaces == [expected] }),
                      mainDisplay().contains(w.r) else { return nil }
                AXUIElementSetMessagingTimeout(ax, 0.2)
                return Guest(child: p, id: w.n, ax: ax, original: w.r)
            }
            return guests.count == count
        }
        try require(ready && p.isRunning && guests.count == count, "missing Chameleon windows \(allOf(pid))")
        try safe()
        // The WindowServer can still be animating the first order-in. Sample
        // the release frames only after the guest reports all its windows.
        spin(0.32)
        try safe()
        let settled = try guests.map { g -> Guest in
            try g.validate()
            guard let r = g.frame(), mainDisplay().contains(r), spacesOf(g.id) == [expected] else {
                throw Failure("launch did not settle on display 1")
            }
            return Guest(child: p, id: g.id, ax: g.ax, original: r)
        }
        let policy = NSRunningApplication(processIdentifier: pid)?.activationPolicy
        try require(policy == (mode.dockApp ? .regular : .accessory),
                    "unexpected launch policy \(String(describing: policy))")
        print("verified \(settled.count) new ordinary window(s) on display 1, \(settled.map { rect($0.original) })")
        return settled.sorted { $0.original.minX < $1.original.minX }
    }

    func panel(_ frame: CGRect, color: NSColor = .windowBackgroundColor, raised: Bool = false) throws -> NSWindow {
        try safe()
        try require(mainDisplay().contains(frame), "panel outside display 1")
        let w = NSPanel(contentRect: appKit(frame), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        w.isReleasedWhenClosed = false
        w.isRestorable = false
        w.hasShadow = false
        w.hidesOnDeactivate = false
        w.animationBehavior = .none
        w.backgroundColor = color
        w.collectionBehavior = [.fullScreenAuxiliary]
        w.level = .init(rawValue: raised ? 1 : 0)
        windows.append(w)
        w.orderFrontRegardless()
        try require(spin(0.5) { spacesOf(w.windowNumber) == [full ?? desktop] && w.isOnActiveSpace }, "test panel in wrong Space")
        return w
    }

    func makeShell() -> NSWindow {
        let w = NSWindow(contentRect: appKit(CGRect(x: 60, y: 140, width: 1100, height: 600)),
                         styleMask: [.titled, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        w.title = "Margin · Display 1 test"
        w.isReleasedWhenClosed = false
        w.isRestorable = false
        w.tabbingMode = .disallowed
        w.collectionBehavior = [.fullScreenPrimary]
        w.backgroundColor = .windowBackgroundColor
        w.titlebarAppearsTransparent = true
        w.titleVisibility = .hidden
        return w
    }

    func enterFullScreen(activate: Bool) throws {
        try safe()
        let w = makeShell()
        for button in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] { w.standardWindowButton(button)?.isHidden = true }
        shell = w
        windows.append(w)
        w.orderFrontRegardless()
        try require(spin(0.6) { spacesOf(w.windowNumber) == [desktop] }, "host in wrong Space")
        try safe()
        if activate {
            let own = AXUIElementCreateApplication(getpid())
            _ = AXUIElementSetAttributeValue(own, kAXFrontmostAttribute as CFString, kCFBooleanTrue)
            NSApp.activate()
            w.makeKeyAndOrderFront(nil)
            try require(spin(0.5) { NSApp.isActive && w.isKeyWindow }, "host unable to become key")
            try safe()
        }
        w.toggleFullScreen(nil)
        let arrived = spin(3) {
            guard let row = ScreenState.read()[primary], row.spaces[row.current] == 4, home.spaces[row.current] == nil,
                  spacesOf(w.windowNumber) == [row.current], w.styleMask.contains(.fullScreen) else { return false }
            full = row.current
            return true
        }
        try require(arrived, "native full screen failed")
        spin(0.65)
        try safe()
        print("one new full-screen Space, owned by test host, frame \(rect(appKit(w.frame)))")
    }

    func check(_ guest: Guest, _ target: CGRect, _ other: Guest? = nil) throws {
        try safe()
        try guest.validate()
        try require(spacesOf(guest.id) == [full ?? desktop] && guest.frame().map { near($0, target) } == true,
                    "guest lost frame or Space")
        let hits = points(target).map { hit($0) }
        if let unexpected = hits.first(where: { $0 != guest.id }) {
            // Only report geometry and whether the obstruction belongs to
            // this experiment. A disappearing overlay still fails the run.
            if let w = win(unexpected) {
                let source = w.pid == guest.pid ? "child" : w.pid == getpid() ? "host" : "outside"
                print("obstruction \(source) layer \(w.layer), bounds \(rect(w.r))")
            } else {
                print("obstruction unavailable on readback")
            }
            throw Failure("hit targets \(hits) expected \(guest.id)")
        }
        if let other {
            let center = CGPoint(x: other.original.midX, y: other.original.midY)
            try require(other.child.isRunning && spacesOf(other.id) == [desktop] && other.frame() == other.original &&
                        hit(center) == other.id,
                        "unrelated document originally \(rect(other.original)), now \(other.frame().map(rect) ?? "missing") on \(spacesOf(other.id))")
        }
    }

    // A test-only keystroke, directly to our child. Never post into the system
    // event stream. Require the exact document to acknowledge it.
    func keyReceipt(_ next: Guest) throws {
        try safe()
        guard let log = logs[next.pid], let f = try? FileHandle(forReadingFrom: log),
              let down = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: true),
              let up = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: false) else {
            throw Failure("missing key fixture")
        }
        defer { try? f.close() }
        try f.seekToEnd()
        try next.validate()
        try require(NSWorkspace.shared.frontmostApplication?.processIdentifier == next.pid &&
                    next.frame().map { mainDisplay().contains($0) } == true, "guest lost focus")
        down.flags = []
        up.flags = []
        down.postToPid(next.pid)
        up.postToPid(next.pid)
        var reply = Data()
        let heard = spin(0.3) {
            if let bytes = try? f.readToEnd() { reply.append(bytes) }
            return String(decoding: reply, as: UTF8.self).contains("EVENT keyDown code 0 flags 0 appActive=true keyWindow=\(next.id)\n")
        }
        try require(heard, "test document did not acknowledge the key")
    }

    // Keep both guest frames contained for the whole move. A cover at just
    // the destination can uncover the inactive guest at the old position.
    func movePair(page: CGRect, a: Guest, b: Guest, peer: Guest, cover: NSWindow, bar: NSWindow) throws {
        let end = page.offsetBy(dx: -150, dy: 30)
        let union = page.union(end).insetBy(dx: -12, dy: -12)
        try require(mainDisplay().contains(union), "move would leave display 1")
        let old = CGPoint(x: page.maxX - 16, y: page.midY)
        let toolbar = appKit(bar.frame).offsetBy(dx: -150, dy: 30)
        cover.setFrame(appKit(union), display: true)
        cover.orderFrontRegardless()
        try require(spin(0.3) { hit(old) == cover.windowNumber }, "outgoing window exposed")
        try safe()
        try a.fit(end)
        try b.fit(end.insetBy(dx: 35, dy: 35))
        try require(hit(old) == cover.windowNumber, "old location exposed during move")
        bar.setFrame(appKit(toolbar), display: true)
        cover.setFrame(appKit(end.insetBy(dx: -12, dy: -12)), display: true)
        cover.order(.below, relativeTo: b.id)
        spin(0.05)
        try check(b, end.insetBy(dx: 35, dy: 35), peer)
        try require(hit(CGPoint(x: end.minX + 16, y: end.midY)) == cover.windowNumber &&
                    hit(CGPoint(x: toolbar.midX, y: toolbar.midY)) == bar.windowNumber &&
                    ![a.id, b.id].contains(hit(old)), "edge or toolbar leaked after move")
        print("both moved, peer stable, toolbar and vacated edge OK")
    }

    func exerciseDesktop() throws {
        try require(CGPreflightPostEventAccess(), "need existing permission to post to the test app")
        let guests = try launch(count: 3)
        let a = guests[0], b = guests[1], other = guests[2]
        let page = CGRect(x: mainDisplay().width - 1000, y: 125, width: 910, height: 475)
        let movedPage = page.offsetBy(dx: -150, dy: 30)
        try require(!other.original.intersects(page.union(movedPage).insetBy(dx: -12, dy: -12)),
                    "insufficient room for independent document")
        let cover = try panel(page.insetBy(dx: -12, dy: -12))
        let bar = try panel(CGRect(x: page.minX, y: page.minY - 38, width: page.width, height: 38), color: .controlAccentColor, raised: true)
        try a.fit(page)
        try b.fit(page.insetBy(dx: 35, dy: 35))
        var samples = [Double](), keys = [Double]()
        defer {
            print("order to target readback (ms) " + samples.map { String(format: "%.2f", $0) }.joined(separator: " "))
            print("order to key receipt (ms) " + keys.map { String(format: "%.2f", $0) }.joined(separator: " "))
        }
        let border = CGPoint(x: page.minX + 16, y: page.midY)
        let toolbarPoint = CGPoint(x: page.midX, y: page.minY - 17)
        for i in 0..<20 {
            try safe()
            let smaller = i % 2 == 1
            let next = smaller ? b : a
            let area = smaller ? page.insetBy(dx: 35, dy: 35) : page
            let edge = smaller ? cover.windowNumber : a.id
            let t = now()
            if smaller {
                // Cover the strip that the smaller document cannot obscure
                // before switching, even if the guest takes time to respond.
                cover.orderFrontRegardless()
                try require(spin(0.3) { hit(border) == edge }, "outgoing edge exposed")
            }
            if i == 0 { try next.focus() }
            else { try next.raise() }
            // Raising is asynchronous. Query just the common center of both
            // documents, without scanning the desktop on every switch.
            let center = CGPoint(x: area.midX, y: area.midY)
            let first = spin(0.3) {
                let top = hit(center)
                return top == next.id || (top == cover.windowNumber && hit(center, below: top) == next.id)
            }
            try require(first, "guest activation did not select the document")
            cover.order(.below, relativeTo: next.id)
            let selected = spin(0.3) { hit(center) == next.id && hit(border) == edge }
            try require(selected, "selection \(i + 1) failed, center \(hit(center)), edge \(hit(border)), wanted \(next.id), cover \(cover.windowNumber)")
            samples.append((now() - t) * 1000)
            try keyReceipt(next)
            keys.append((now() - t) * 1000)
            for delay in [0.025, 0.275] {
                spin(delay)
                try check(next, area, other)
                try require(hit(border) == edge && hit(toolbarPoint) == bar.windowNumber, "unstable edge or lost toolbar")
            }
        }
        print("verified \(keys.count) switches at 25 and 300 ms, center and corners, exposed edge, toolbar, peer and Spaces")
        try movePair(page: page, a: a, b: b, peer: other, cover: cover, bar: bar)
        try a.fit(a.original)
        try b.fit(b.original)
        try require(other.frame() == other.original, "peer moved after release")
        try safe()
    }

    func exerciseFullScreen() throws {
        let early = mode.beforeFirstWindow
        let desktopArea = appKit(NSScreen.screens[0].visibleFrame)
        let existing = early ? nil : try launch(count: 1)[0]
        try enterFullScreen(activate: mode == .activeHost)
        guard let space = full, let w = shell else { throw Failure("missing shell") }
        let guest = try existing ?? launch(count: 1, into: space)[0]
        moved.append(guest)
        if !early { try guest.move(to: space) }
        try safe()
        if !early { try guest.focus() }
        spin(0.2)
        try safe()
        let shellArea = mode == .inset ? desktopArea.intersection(appKit(w.frame)) : appKit(w.frame)
        if mode == .inset { print("CONTROL ONLY, restricted to desktop \(rect(desktopArea))") }
        print("host visible frame \(rect(appKit(NSScreen.screens[0].visibleFrame)))")
        if mode == .activeHost { try require(NSApp.isActive && w.isKeyWindow, "host lost activation") }
        let inset = max(shellArea.minY, NSScreen.screens.first?.safeAreaInsets.top ?? 0)
        for (side, bar) in [(true, true), (false, true), (true, false), (false, false)] {
            let top = inset + (bar ? 42 : 8)
            let area = CGRect(x: shellArea.minX + (side ? 260 : 8), y: top,
                              width: shellArea.width - 268, height: shellArea.maxY - top - 8)
            print("\(side ? "left" : "right"), toolbar \(bar)")
            var settable = DarwinBoolean(false)
            let frameResult = AXUIElementIsAttributeSettable(guest.ax, "AXFrame" as CFString, &settable)
            print("AXFrame status \(frameResult.rawValue), settable \(settable.boolValue)")
            try guest.fit(area, sizeFirst: mode == .sizeFirst, locally: mode == .local)
            try guest.raise()
            w.order(.below, relativeTo: guest.id)
            spin(0.03)
            try check(guest, area)
            spin(0.3)
            try check(guest, area)
            print("bounds, hit targets and Space count stable for 300 ms")
        }
    }

    func restore() -> Bool {
        var ok = restoreNative()
        for g in moved where g.child.isRunning {
            do {
                guard display == CGMainDisplayID(), let row = ScreenState.read()[primary], row.spaces[desktop] == 0,
                      g.frame().map({ mainDisplay().contains($0) }) == true else { throw Failure("guest or desktop gone") }
                if spacesOf(g.id) == [full] { try g.move(to: desktop) }
                try require(spacesOf(g.id) == [desktop], "guest on unexpected Space")
                try g.fit(g.original)
            } catch { print("return failed \(error)"); ok = false }
        }
        for p in children where p.isRunning { p.terminate() }
        for p in children where !spin(1, until: { !p.isRunning }) {
            if p.isRunning { p.interrupt() }
            if !spin(0.5, until: { !p.isRunning }) { ok = false }
        }
        if let w = shell, w.styleMask.contains(.fullScreen) {
            w.toggleFullScreen(nil)
            spin(2.5) { !w.styleMask.contains(.fullScreen) && ScreenState.read()[self.primary]?.spaces == self.home.spaces }
        }
        for w in windows.reversed() { w.orderOut(nil); w.close() }
        // The last native Space may disappear well after close() returns.
        // Don't race that transition or override a later user selection.
        if mode.nativePair { spin(3) { ScreenState.read()[primary]?.spaces == home.spaces } }
        spin(mode.nativePair ? 0.55 : 0.3)
        if mayRestore, display == CGMainDisplayID(), unlocked(), Lab.inputCount() == userInput,
           let s = ScreenState.read()[primary], s.current == desktop, s.current != home.current,
           s.spaces == home.spaces, s.owners == home.owners {
            setCurrent(cid, primary as CFString, home.current)
        }
        spin(2) { ScreenState.read() == base }
        spin(0.35)
        let back = ScreenState.read() == base
        print("cleanup: guests exited \(children.allSatisfy { !$0.isRunning }), display Spaces restored \(back), release \(ok)")
        return ok && back
    }
}

func selfCheck() throws {
    let home = ScreenState(current: 11, spaces: [1: 0, 11: 4])
    let desk = ScreenState(current: 1, spaces: home.spaces)
    let full = ScreenState(current: 15, spaces: [1: 0, 11: 4, 15: 4], owners: [15: getpid()])
    let leak = ScreenState(current: 15, spaces: [1: 0, 11: 4, 15: 4, 16: 4], owners: full.owners)
    let wrongOwner = ScreenState(current: 15, spaces: full.spaces, owners: [15: 0])
    try require(desk.matches(home, desktop: 1, added: nil), "desktop")
    try require(full.matches(home, desktop: 1, added: 15), "host space")
    try require(!leak.matches(home, desktop: 1, added: 15), "leaked space")
    try require(!wrongOwner.matches(home, desktop: 1, added: 15), "wrong host owner")
    let split = ScreenState(current: 15, spaces: full.spaces)
    try require(split.matches(home, desktop: 1, added: 15, owner: nil) &&
                !split.matches(home, desktop: 1, added: 15) &&
                !full.matches(home, desktop: 1, added: 15, owner: nil), "shared owner")
    try NativePair.selfCheck()
    let parked = try home.adding(16, owner: 42)
    let pair = try split.adding(16, owner: 42)
    try require(pair.matches(parked, desktop: 1, added: 15, owner: nil) &&
                !pair.matches(home, desktop: 1, added: 15, owner: nil) &&
                (try? parked.adding(16, owner: 42)) == nil && (try? parked.adding(17, owner: 0)) == nil,
                "temporary Space ownership")
    try require(!home.matches(home, desktop: 1, added: 11), "reused space")
    try require(!full.matches(home, desktop: 1, added: nil), "wrong current space")
    let r = CGRect(x: 5, y: 8, width: 700, height: 450)
    try require(near(r, r.offsetBy(dx: 1, dy: -1)) && !near(r, r.offsetBy(dx: 0, dy: 2)), "frame tolerance")
    try require(points(r).count == 5 && points(r).allSatisfy(r.contains), "targets")
    print("self-check passed")
}

setvbuf(stdout, nil, _IOLBF, 0)
do {
    try selfCheck()
    let args = Array(CommandLine.arguments.dropFirst())
    if args == ["--self-check"] { exit(0) }
    print("""
    Display 1 only, existing permissions, temporary Chameleon processes. No browser, installed app or settings.
    --desktop       Switch 20 times, recheck after 300 ms, then move both documents. Keys only to the child.
    --full-screen   Enter native full screen with the test host, place one ordinary guest and verify four fits.
    --joined        Join a test document in one native Space. Check four layouts and local page switches.
    --joined-release  Check if the document can leave while the shell's Space stays current.
    --joined-return   Expand the shell first, then return the separated document in the background.
    --exchange        Exchange two native documents in distinct test apps and release both.
    --early         Assign the fresh child before its only window is created, then check the same fits.
    --size-first    As --early, set size, position, then size.
    --regular       As --full-screen with an ordinary Dock application.
    --regular-early As --early with an ordinary Dock application.
    --active-host   As --early, with a focused native full-screen host.
    --local         As --early, let the guest resize its own window through AppKit.
    --inset-control As --early, restrict placement to the desktop's usable bounds. Diagnostic only.
    Verify input targets by hit testing, inspect Spaces during every step, restore original state on exit.
    """)
    if args.isEmpty || args == ["--dry-run"] { exit(0) }
    guard args.count == 1, let mode = Mode(rawValue: args[0]) else { throw Failure("unknown arguments") }
    try preflight(mode)
    for name in [SIGHUP, SIGTERM, SIGINT] { signal(name) { _ in interrupted = 1 } }
    _ = NSApplication.shared
    NSApp.setActivationPolicy(.accessory)
    NSApp.finishLaunching()
    let lab = try Lab(mode)
    var result = 0
    do {
        try lab.start()
        if mode.nativePair { try lab.exerciseJoined() }
        else if mode == .desktop { try lab.exerciseDesktop() }
        else { try lab.exerciseFullScreen() }
    } catch { print("STOP \(error)"); result = 1 }
    if !lab.restore() { result = 3 }
    exit(Int32(result))
} catch {
    print("STOP \(error)")
    exit(2)
}
