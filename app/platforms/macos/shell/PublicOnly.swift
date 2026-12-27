// What macOS's public calls can do in the place of the private ones hosting needs. Each part of it goes over to them by
// itself in a macOS that no longer has its functions, or whose functions answer nothing (`StandIns`): hosting goes on. With
// `MarginPublicOnly` YES (read once at the start) there's no private function at all: for measuring what each is for.
//
// - A window's bounds and whether it's drawn: `CGWindowListCopyWindowInfo` (as drawn, not the window server's model).
// - An app started: `NSWorkspace.openApplication` (it has its Dock icon; no public start without one).
// - The front app set: AppKit's and Accessibility's own; the Dock, Stage Manager: nothing (docs/PRIVATE-APIS.md "Public calls only").
// - Accessibility's window as the window list's: its place in both lists (`WindowMatch`).

import AppKit
import ApplicationServices

nonisolated enum PublicOnly {
    static let on = !PrivateCalls.inTests && UserDefaults.standard.bool(forKey: "MarginPublicOnly")
    // Functions this run takes as gone, to try what's left without them: `MarginWithout`, a list of their names.
    static let without: Set<String> = PrivateCalls.inTests ? [] : Set(UserDefaults.standard.stringArray(forKey: "MarginWithout") ?? [])
    // The app's own resolver, and the parts a public call stands in for in this run. (None in a test: its own are its own.)
    static let standIns = StandIns(RealPrivateResolver())
    static let lost: Set<HostPart> = PrivateCalls.inTests ? [] : Set(standIns.lost.keys)
}

// What hosting needs of private functions, each part by itself.
nonisolated enum HostPart: String, CaseIterable, Sendable {
    case spaces // the Spaces: all of its reads or none, a made-up Space never beside a real one
    case bounds // a window's place
    case open // an app's start, its options' names with it
    case number // Accessibility's window as the window list's
}

// `_AXUIElementGetWindow`'s place: the window of the app's list with the element's own place and size, the first of the
// list's not another element's (both lists run from the front to the back). An element keeps the number it got.
nonisolated final class WindowMatch: @unchecked Sendable {
    static let shared = WindowMatch()
    static let name = "_AXUIElementGetWindow"
    static let real: (@convention(c) (AXUIElement, UnsafeMutablePointer<CGWindowID>) -> AXError)? =
        PublicOnly.on ? nil : privateSymbol(name, in: UnsafeMutableRawPointer(bitPattern: -2)).map { unsafeBitCast($0, to: (@convention(c) (AXUIElement, UnsafeMutablePointer<CGWindowID>) -> AXError).self) }
    private let lock = NSLock()
    private var known: [AXUIElement: CGWindowID] = [:]
    private var told = false
    var tells: Bool { lock.lock(); defer { lock.unlock() }; return told }
    // One the real one told. (Its element is of use where a window's place is read by Accessibility: `place`.)
    func told(_ e: AXUIElement, _ n: CGWindowID) {
        lock.lock()
        told = true
        let new = PublicOnly.lost.contains(.bounds) && known[e] != n
        if new { known[e] = n }
        lock.unlock()
        guard new else { return }
        var pid: pid_t = 0
        guard AXUIElementGetPid(e, &pid) == .success, let mine = own(e, pid) else { return }
        lock.lock(); reads[n] = mine; lock.unlock()
    }
    // (Its own of each window for `place`, asked on the main thread: an app that doesn't answer isn't waited for. A limit is
    // one object's, and the ones in `known` are the engine's too, which waits for a write.)
    private var reads: [CGWindowID: AXUIElement] = [:]
    private func own(_ e: AXUIElement, _ pid: pid_t) -> AXUIElement? {
        var v: AnyObject?
        guard AXUIElementCopyAttributeValue(axApp(pid), kAXWindowsAttribute as CFString, &v) == .success,
              let mine = (v as? [AXUIElement])?.first(where: { CFEqual($0, e) }), AXUIElementSetMessagingTimeout(mine, 0.05) == .success else { return nil }
        return mine
    }

    private func rect(_ e: AXUIElement) -> CGRect? {
        var p: AnyObject?, s: AnyObject?, at = CGPoint.zero, size = CGSize.zero
        guard AXUIElementCopyAttributeValue(e, kAXPositionAttribute as CFString, &p) == .success, AXUIElementCopyAttributeValue(e, kAXSizeAttribute as CFString, &s) == .success,
              let p, let s, CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID(),
              AXValueGetValue(p as! AXValue, .cgPoint, &at), AXValueGetValue(s as! AXValue, .cgSize, &size) else { return nil }
        return CGRect(origin: at, size: size)
    }
    static func rows(_ pid: pid_t, drawn: Bool = false) -> [(CGWindowID, CGRect)] {
        ((CGWindowListCopyWindowInfo([.optionAll, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []).compactMap {
            guard ($0[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == pid, let n = ($0[kCGWindowNumber as String] as? NSNumber)?.uint32Value,
                  ($0[kCGWindowLayer as String] as? NSNumber)?.intValue == 0, ($0[kCGWindowAlpha as String] as? NSNumber)?.doubleValue != 0,
                  !drawn || ($0[kCGWindowIsOnscreen as String] as? Bool) == true,
                  let b = $0[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b) else { return nil }
            return (n, r)
        }
    }

    // A window's place by Accessibility, where its element is known: the window list has it as drawn (a thumbnail of Stage
    // Manager's, a window growing in).
    // (One that didn't answer isn't asked again for a second: each ask holds the main thread 50 ms, and a window's place is
    // read every 4 ms as it's waited for.)
    private var silent: [CGWindowID: Double] = [:]
    func place(of n: CGWindowID) -> CGRect? {
        let now = ProcessInfo.processInfo.systemUptime
        lock.lock(); let e = reads[n], rests = now - (silent[n] ?? -10) < 1; lock.unlock()
        guard let e, !rests else { return nil }
        let at = rect(e)
        if at == nil, ProcessInfo.processInfo.systemUptime - now > 0.04 { lock.lock(); silent[n] = now; lock.unlock() }
        return at
    }

    func number(_ e: AXUIElement) -> CGWindowID? {
        lock.lock(); let was = known[e]; lock.unlock()
        if let was, PublicCalls.info(was) != nil { return was }
        var role: AnyObject?
        guard AXUIElementCopyAttributeValue(e, kAXRoleAttribute as CFString, &role) == .success, role as? String == kAXWindowRole else { return nil }
        var pid: pid_t = 0
        guard AXUIElementGetPid(e, &pid) == .success else { return nil }
        for turn in 0..<3 {
            if let r = rect(e), r.width > 1, r.height > 1 {
                lock.lock()
                let taken = Set(known.filter { $0.key != e }.values)
                lock.unlock()
                let free = Self.rows(pid).filter { !taken.contains($0.0) }
                var found = free.first { abs($0.1.minX - r.minX) < 1.5 && abs($0.1.minY - r.minY) < 1.5 && abs($0.1.width - r.width) < 1.5 && abs($0.1.height - r.height) < 1.5 }?.0
                // Drawn elsewhere than it is (Stage Manager's strip, a window growing in): its place among the app's own not
                // matched yet, both lists from the front to the back, when there are as many of each.
                if found == nil, turn > 0 {
                    var v: AnyObject?
                    let app = axApp(pid)
                    if AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &v) == .success, let all = v as? [AXUIElement] {
                        lock.lock(); let left = all.filter { known[$0] == nil }; lock.unlock()
                        // (Else of the drawn ones: an app keeps panels made and never shown, Font Book two.)
                        let shown = free.filter { $0.1.width > 30 && $0.1.height > 30 }, drawn = Set(Self.rows(pid, drawn: true).map(\.0))
                        if let i = left.firstIndex(of: e), let list = [shown, shown.filter { drawn.contains($0.0) }].first(where: { $0.count == left.count }) { found = list[i].0 }
                    }
                }
                if let found { let mine = own(e, pid); lock.lock(); known[e] = found; reads[found] = mine; lock.unlock(); return found }
            }
            usleep(8000)
        }
        return nil
    }
}

// The window list's number of an element's window. (Looked up, not linked: Margin wouldn't start in a macOS without it.)
// An app's Accessibility element, the only way to one. Off the main thread never Margin's own: Accessibility answers for the
// process that asks right there, on its thread, out of AppKit, which ends the app for it (27.3, the crash of 2026-12-27). There
// it's an element of no app: every question to it is an error. And never the whole system's (`AXUIElementCreateSystemWide`):
// it asks whichever app has the keys, Margin among them. (tests/own-accessibility.test.ts)
nonisolated func axApp(_ pid: pid_t) -> AXUIElement { AXUIElementCreateApplication(pid == getpid() && !Thread.isMainThread ? 0 : pid) }

nonisolated func windowNumber(_ e: AXUIElement, _ id: UnsafeMutablePointer<CGWindowID>) -> AXError {
    if let real = WindowMatch.real {
        let said = real(e, id)
        if said == .success { WindowMatch.shared.told(e, id.pointee); return said }
        // (Some have none. One that never told any yet may not tell any more.)
        if WindowMatch.shared.tells { return said }
    }
    guard let n = WindowMatch.shared.number(e) else { return .failure }
    id.pointee = n
    return .success
}

nonisolated enum PublicCalls {
    // (By its number whether it's drawn or not: `optionIncludingWindow` leaves out a hidden app's.)
    static func info(_ n: CGWindowID) -> [String: Any]? {
        var key: UnsafeRawPointer? = UnsafeRawPointer(bitPattern: UInt(n))
        guard n > 0, let one = CFArrayCreate(nil, &key, 1, nil) else { return nil }
        return (CGWindowListCreateDescriptionFromArray(one) as? [[String: Any]])?.first
    }

    static let connection: @convention(c) () -> UInt32 = { 1 }
    static let bounds: @convention(c) (UInt32, UInt32, UnsafeMutablePointer<CGRect>) -> Int32 = { _, n, out in
        guard let i = info(n), let b = i[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b) else { return 1 }
        out.pointee = (i[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == getpid() ? r : WindowMatch.shared.place(of: n) ?? r
        return 0
    }
    static let orderedIn: @convention(c) (UInt32, UInt32, UnsafeMutablePointer<Bool>) -> Int32 = { _, n, out in
        guard let i = info(n) else { return 1 }
        out.pointee = (i[kCGWindowIsOnscreen as String] as? Bool) == true
        return 0
    }
    // (One Space, 1, the Desktop shown: a window drawn is on it.)
    static let spaces: @convention(c) (UInt32, Int32, CFArray) -> Unmanaged<CFArray>? = { _, _, list in
        let here = ((list as? [NSNumber]) ?? []).contains { (info($0.uint32Value)?[kCGWindowIsOnscreen as String] as? Bool) == true }
        return .passRetained((here ? [NSNumber(value: 1)] : []) as CFArray)
    }
    static let displays: @convention(c) (UInt32) -> Unmanaged<CFArray>? = { _ in
        let uuid = CGDisplayCreateUUIDFromDisplayID(CGMainDisplayID()).flatMap { CFUUIDCreateString(nil, $0.takeRetainedValue()) as String? } ?? "Main"
        let space: [String: Any] = ["id64": 1, "ManagedSpaceID": 1, "type": 0, "uuid": ""]
        return .passRetained([["Display Identifier": uuid, "Spaces": [space], "Current Space": space] as [String: Any]] as CFArray)
    }

    static func start(_ url: URL, arguments: [String], hidden: Bool, done: @escaping @Sendable (Bool, Error?) -> Void) {
        let c = NSWorkspace.OpenConfiguration()
        c.activates = false
        c.addsToRecentItems = false
        c.promptsUserIfNeeded = true
        c.hides = hidden
        c.arguments = arguments
        NSWorkspace.shared.openApplication(at: url, configuration: c) { app, error in done(app != nil, error) }
    }
    static let open: HostPrivate.OpenURLs = { _, url, options, done in
        let o = options as NSDictionary
        nonisolated(unsafe) let done = done
        start(url as URL, arguments: (o["_kLSOpenOptionArgumentsKey"] as? [String]) ?? [], hidden: (o["_kLSOpenOptionHideKey"] as? Bool) == true) { done(nil, $0, $1 as CFError?) }
    }
    // The start options' names (no private symbol read: names of this file's own).
    nonisolated(unsafe) static let keys: [String: UnsafeMutablePointer<CFString>] = HostCalls.launchKeys.reduce(into: [:]) {
        let p = UnsafeMutablePointer<CFString>.allocate(capacity: 1)
        p.initialize(to: $1 as CFString)
        $0[$1] = p
    }
}

// The system's functions, and for each part that's lost its public stand-ins (`lost`, why with it). Looked at once, at the
// start: gone is a part with a function missing, or with functions that answer nothing of what's on the screen.
nonisolated final class StandIns: PrivateResolver, @unchecked Sendable {
    private let real: PrivateResolver
    let lost: [HostPart: String]
    private let connected: Bool

    // `shown`: windows on the screen now. (Three at least, or an answer of nothing for all of them says nothing.)
    init(_ real: PrivateResolver, number: Bool = WindowMatch.real != nil, refusing: Bool = PrivateCalls.inTests, shown: () -> [Int] = StandIns.shown) {
        self.real = real
        var lost: [HostPart: String] = [:]
        func missing(_ names: [String], _ framework: PrivateFramework) -> String? {
            let gone = names.filter { real.function($0, in: framework) == nil }
            return gone.isEmpty ? nil : gone.count == names.count && names.count > 1 ? "\(names[0]) and the rest missing" : gone.joined(separator: ", ") + " missing"
        }
        lost[.spaces] = missing(PrivateCalls.spaceFunctions, .skyLight)
        lost[.bounds] = missing(PrivateCalls.geometryFunctions, .skyLight)
        lost[.open] = missing(HostCalls.launchFunctions + HostCalls.launchKeys, .launchServices)
        if !number { lost[.number] = "\(WindowMatch.name) missing" }
        let sky = SkyLight(resolver: real, availability: PrivateCalls.evaluate(real), refusing: refusing)
        connected = sky.isConnected
        if !connected {
            for part in [HostPart.spaces, .bounds] where lost[part] == nil { lost[part] = "SLSMainConnectionID answers nothing" }
        } else if lost[.spaces] == nil || lost[.bounds] == nil {
            let windows = shown()
            if lost[.spaces] == nil {
                if (sky.managedDisplaySpaces().flatMap(DisplaySpaces.parse) ?? []).allSatisfy(\.spaces.isEmpty) { lost[.spaces] = "SLSCopyManagedDisplaySpaces answers nothing" }
                else if windows.count > 2, windows.allSatisfy({ sky.spaces(forWindows: [UInt32($0)])?.isEmpty != false }) { lost[.spaces] = "SLSCopySpacesForWindows answers nothing" }
            }
            if lost[.bounds] == nil, windows.count > 2, windows.allSatisfy({ sky.modelBounds(of: $0) == nil }) { lost[.bounds] = "SLSGetWindowBounds answers nothing" }
        }
        self.lost = lost
    }
    static func shown() -> [Int] {
        ((CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []).lazy
            .filter { ($0[kCGWindowLayer as String] as? NSNumber)?.intValue == 0 && ($0[kCGWindowAlpha as String] as? NSNumber)?.doubleValue != 0 }
            .compactMap { ($0[kCGWindowNumber as String] as? NSNumber)?.intValue }.prefix(8).map { $0 }
    }

    // For the log, where anything's lost.
    var line: String? {
        if PublicOnly.on { return "private calls: none in this run (MarginPublicOnly)" }
        guard !lost.isEmpty else { return nil }
        return "private calls: public ones in their place: " + HostPart.allCases.compactMap { p in lost[p].map { "\(p.rawValue) (\($0))" } }.joined(separator: ", ")
    }

    var version: String { real.version }
    var build: String? { real.build }
    func open(_ framework: PrivateFramework) -> Bool {
        switch framework {
        case .skyLight: return real.open(framework) || lost[.spaces] != nil || lost[.bounds] != nil
        case .launchServices: return real.open(framework) || lost[.open] != nil
        case .hiServices: return real.open(framework)
        }
    }
    func function(_ name: String, in framework: PrivateFramework) -> UnsafeRawPointer? {
        func p<T>(_ f: T) -> UnsafeRawPointer { unsafeBitCast(f, to: UnsafeRawPointer.self) }
        let spaces = lost[.spaces] != nil
        switch name {
        case "SLSMainConnectionID" where !connected: return p(PublicCalls.connection)
        case "SLSGetWindowBounds" where lost[.bounds] != nil: return p(PublicCalls.bounds)
        case "SLSCopySpacesForWindows" where spaces: return p(PublicCalls.spaces)
        case "SLSCopyManagedDisplaySpaces" where spaces: return p(PublicCalls.displays)
        case "SLSWindowIsOrderedIn" where spaces: return p(PublicCalls.orderedIn)
        // (Never one of the system's asked about the made-up Space, nor anything of it with the made-up connection.)
        case "SLSProcessAssignToSpace" where spaces, "SLSSpaceGetType" where spaces: return nil
        case _ where !connected && name.hasPrefix("SLS"): return nil
        case _ where lost[.open] != nil && HostCalls.launchFunctions.contains(name): return p(PublicCalls.open)
        case _ where lost[.open] != nil && HostCalls.launchKeys.contains(name): return PublicCalls.keys[name].map { UnsafeRawPointer($0) }
        default: return real.function(name, in: framework)
        }
    }
}

// The Dock's own hiding through System Events, whose dictionary has it (`autohide of dock preferences`). It needs Automation:
// asked for once in a build that may ask, refused without a question in the signed app (docs/PRIVATE-APIS.md). Read from the
// Dock's own settings.
nonisolated enum PublicDock {
    static var hidden: Bool {
        CFPreferencesAppSynchronize("com.apple.dock" as CFString)
        return (CFPreferencesCopyAppValue("autohide" as CFString, "com.apple.dock" as CFString) as? Bool) == true
    }
    nonisolated(unsafe) private static var scripts: [Bool: NSAppleScript] = [:]
    static func hide(_ on: Bool) {
        let s = scripts[on] ?? NSAppleScript(source: "tell application \"System Events\" to set autohide of dock preferences to \(on)")!
        scripts[on] = s
        var e: NSDictionary?
        s.executeAndReturnError(&e)
        if let e { let said = (e[NSAppleScript.errorMessage] as? String) ?? "?"; DispatchQueue.main.async { Diagnostics.warn("desktop: System Events: \(said)") } }
    }
}
