// Margin with no private function at all (`MarginPublicOnly` YES, read once at the start): what macOS's public calls can do
// in their place, or nothing. For measuring what each is for, and what's left if one goes; usually off.
//
// - A window's bounds and whether it's drawn: `CGWindowListCopyWindowInfo` (as drawn, not the window server's model).
// - An app started: `NSWorkspace.openApplication` (it has its Dock icon; no public start without one).
// - The front app set: AppKit's and Accessibility's own; the Dock, Stage Manager: nothing (docs/PRIVATE-APIS.md "Public calls only").
// - Accessibility's window as the window list's: its place in both lists (`WindowMatch`).

import AppKit
import ApplicationServices

nonisolated enum PublicOnly {
    static let on = !PrivateCalls.inTests && UserDefaults.standard.bool(forKey: "MarginPublicOnly")
}

// `_AXUIElementGetWindow`'s place: the window of the app's list with the element's own place and size, the first of the
// list's not another element's (both lists run from the front to the back). An element keeps the number it got.
nonisolated final class WindowMatch: @unchecked Sendable {
    static let shared = WindowMatch()
    private let lock = NSLock()
    private var known: [AXUIElement: CGWindowID] = [:]
    // (Its own of each window for `place`, asked on the main thread: an app that doesn't answer isn't waited for. A limit is
    // one object's, and the ones in `known` are the engine's too, which waits for a write.)
    private var reads: [CGWindowID: AXUIElement] = [:]
    private func own(_ e: AXUIElement, _ pid: pid_t) -> AXUIElement? {
        var v: AnyObject?
        guard AXUIElementCopyAttributeValue(AXUIElementCreateApplication(pid), kAXWindowsAttribute as CFString, &v) == .success,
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
                    let app = AXUIElementCreateApplication(pid)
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

nonisolated func windowNumber(_ e: AXUIElement, _ id: UnsafeMutablePointer<CGWindowID>, _ real: (AXUIElement, UnsafeMutablePointer<CGWindowID>) -> AXError) -> AXError {
    guard PublicOnly.on else { return real(e, id) }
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
    static let spaceType: @convention(c) (UInt32, UInt64) -> Int32 = { _, _ in 0 }

    static let open: HostPrivate.OpenURLs = { _, url, options, done in
        let o = options as NSDictionary
        let c = NSWorkspace.OpenConfiguration()
        c.activates = false
        c.addsToRecentItems = false
        c.promptsUserIfNeeded = true
        c.hides = (o["_kLSOpenOptionHideKey"] as? Bool) == true
        c.arguments = (o["_kLSOpenOptionArgumentsKey"] as? [String]) ?? []
        NSWorkspace.shared.openApplication(at: url as URL, configuration: c) { app, error in done(nil, app != nil, error as CFError?) }
    }
    // The start options' names (no private symbol read: names of this file's own).
    nonisolated(unsafe) static let keys: [String: UnsafeMutablePointer<CFString>] = HostCalls.launchKeys.reduce(into: [:]) {
        let p = UnsafeMutablePointer<CFString>.allocate(capacity: 1)
        p.initialize(to: $1 as CFString)
        $0[$1] = p
    }
}

nonisolated final class PublicResolver: PrivateResolver, @unchecked Sendable {
    private let system = RealSystemVersion()
    var version: String { system.version }
    var build: String? { system.build.map { $0 + ", public calls only" } }
    func open(_ framework: PrivateFramework) -> Bool { true }
    func function(_ name: String, in framework: PrivateFramework) -> UnsafeRawPointer? {
        func p<T>(_ f: T) -> UnsafeRawPointer { unsafeBitCast(f, to: UnsafeRawPointer.self) }
        switch name {
        case "SLSMainConnectionID": return p(PublicCalls.connection)
        case "SLSGetWindowBounds": return p(PublicCalls.bounds)
        case "SLSWindowIsOrderedIn": return p(PublicCalls.orderedIn)
        case "SLSCopySpacesForWindows": return p(PublicCalls.spaces)
        case "SLSCopyManagedDisplaySpaces": return p(PublicCalls.displays)
        case "SLSSpaceGetType": return p(PublicCalls.spaceType)
        case "_LSOpenURLsWithCompletionHandler": return p(PublicCalls.open)
        default: return PublicCalls.keys[name].map { UnsafeRawPointer($0) }
        }
    }
}

nonisolated struct RealSystemVersion {
    var version: String { let v = ProcessInfo.processInfo.operatingSystemVersion; return "\(v.majorVersion).\(v.minorVersion)" }
    var build: String? {
        var size = 0
        guard sysctlbyname("kern.osversion", nil, &size, nil, 0) == 0, size > 0 else { return nil }
        var bytes = [CChar](repeating: 0, count: size)
        guard sysctlbyname("kern.osversion", &bytes, &size, nil, 0) == 0 else { return nil }
        return String(cString: bytes)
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
