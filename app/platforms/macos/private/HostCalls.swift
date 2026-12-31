// The host's private calls (docs/MARGIN-APP.md phase 3, docs/PRIVATE-APIS.md rows 26, 30-35, 40-45): what Margin needs, beyond
// the parts PrivateCalls.swift already checks, to show another app's window in its page area.
//
// - LaunchServices: an app started with no Dock icon (`_LSOpenURLsWithCompletionHandler` with the UIElement
//   option), and its notifications, which say when someone opens that app from outside (the Dock, Finder, a link):
//   code 659 an open request (561, the no-Dock instance promoted to a normal app, isn't acted on).
// - SkyLight: a Space's type.
//
// - The front app (a part of its own, PanesActive.swift, PaneRecords.swift; docs/PRIVATE-APIS.md rows 40-45): the window
//   server's front process read (`SLPSGetFrontProcess`) and set (`_SLPSSetFrontProcessWithOptions`), a window of its app
//   made key by the window server's event records (`SLPSPostEventRecordTo`, the records' layout checked at launch with
//   `SLEventRecordPointer`), a pid's process serial number and back (HIServices' `GetProcessForPID`, `GetProcessPID`).
//   Off: the front app changed through AppKit and Accessibility alone.
//
// The same rules as PrivateCalls.swift: everything looked up at launch (`HostCalls.check`, one log line), anything
// missing turns the host off for the run (Margin then never hosts; the setting says so in the log), every function optional, every wrapper refusing under MARGIN_APP_TESTS. The outside-open notifications
// are a part of their own: off, the host still runs and an outside open isn't heard.
// The log holds names, counts and results only.

import AppKit

enum HostCalls {
    // SkyLight's (the Space reads and geometry are PrivateCalls' parts, which the host also needs).
    nonisolated static let skyFunctions = ["SLSMainConnectionID"]
    // A Space's type. (Its own: without it, the type is read in the list of Spaces.)
    nonisolated static let typeFunctions = ["SLSSpaceGetType"]
    // LaunchServices': the open and its option keys (data symbols: each a CFStringRef).
    nonisolated static let launchFunctions = ["_LSOpenURLsWithCompletionHandler"]
    nonisolated static let launchKeys = ["_kLSOpenOptionUIElementLaunchKey", "_kLSOpenOptionActivateKey", "_kLSOpenOptionHideKey",
                                         "_kLSOpenOptionAddToRecentsKey", "_kLSOpenOptionArgumentsKey"]
    // The outside-open notifications (their own part).
    nonisolated static let noteFunctions = ["_LSScheduleNotificationOnQueueWithBlock", "_LSModifyNotification", "_LSASNCreateWithPid"]

    // The front app (its own part): SkyLight's records and front process, HIServices' process serial numbers.
    nonisolated static let activeFunctions = ["SLPSPostEventRecordTo", "SLEventRecordPointer", "SLPSGetFrontProcess", "_SLPSSetFrontProcessWithOptions"]
    nonisolated static let processFunctions = ["GetProcessForPID", "GetProcessPID"]

    nonisolated struct Availability: Equatable, Sendable {
        var host = false // launch, Spaces' types: everything the engine needs of its own
        var opens = false // the outside-open notifications
        var panesActive = false // the front app read and set, a window made key (the records' layout checked at launch)
        var missing: [String] = []
        var reasons: [String: String] = [:] // "host", "outside opens", "panes active"
        var functionsFound = 0, functionsTotal = 0
        static let off = Availability()

        func line(build: String?) -> String {
            func part(_ name: String, _ on: Bool) -> String { on ? "\(name) ok" : "\(name) off: \(reasons[name] ?? "not checked")" }
            return "private calls (host) on \(build ?? "build unknown"): \(part("host", host)) (\(functionsFound)/\(functionsTotal) functions and keys); "
                + "\(part("outside opens", opens)); \(part("panes active", panesActive))"
        }
    }

    // `base`: PrivateCalls' own check, whose parts the host builds on (the Space reads, geometry).
    nonisolated static func evaluate(_ resolver: PrivateResolver, base: PrivateCalls.Availability) -> Availability {
        var a = Availability()
        let sky = resolver.open(.skyLight)
        let ls = resolver.open(.launchServices)
        var problems: [String] = []
        var noteProblems: [String] = []
        func lack(_ name: String, _ into: inout [String]) {
            if !a.missing.contains(name) { a.missing.append(name) }
            into.append("\(name) missing")
        }
        if !sky { problems.append("SkyLight.framework didn't open") }
        if !ls { problems.append("LaunchServices.framework didn't open"); noteProblems.append("LaunchServices.framework didn't open") }
        a.functionsTotal = skyFunctions.count + typeFunctions.count + launchFunctions.count + launchKeys.count + noteFunctions.count
        for name in skyFunctions where sky {
            if resolver.function(name, in: .skyLight) != nil { a.functionsFound += 1 } else { lack(name, &problems) }
        }
        for name in typeFunctions where sky {
            if resolver.function(name, in: .skyLight) != nil { a.functionsFound += 1 } else { a.missing.append(name) }
        }
        for name in launchFunctions + launchKeys where ls {
            if resolver.function(name, in: .launchServices) != nil { a.functionsFound += 1 } else { lack(name, &problems) }
        }
        for name in noteFunctions where ls {
            if resolver.function(name, in: .launchServices) != nil { a.functionsFound += 1 } else { lack(name, &noteProblems) }
        }
        // What the host needs of PrivateCalls' parts.
        if problems.isEmpty {
            for (part, on) in [("spaces", base.spaces), ("geometry", base.geometry)] where !on {
                problems.append("the \(part) part is off")
            }
        }
        func why(_ list: [String]) -> String? {
            guard !list.isEmpty else { return nil }
            let shown = list.prefix(2).joined(separator: ", ")
            return list.count > 2 ? "\(shown) and \(list.count - 2) more" : shown
        }
        a.host = problems.isEmpty
        a.reasons["host"] = why(problems)
        a.opens = a.host && noteProblems.isEmpty
        a.reasons["outside opens"] = a.host ? why(noteProblems) : "the host is off"
        // The front app: SkyLight's four, HIServices' two (the records' layout is the launch check's, `check`).
        var activeProblems: [String] = []
        for name in activeFunctions where sky && resolver.function(name, in: .skyLight) == nil { activeProblems.append("\(name) missing") }
        let services = resolver.open(.hiServices)
        if !services { activeProblems.append("HIServices.framework didn't open") }
        for name in processFunctions where services && resolver.function(name, in: .hiServices) == nil { activeProblems.append("\(name) missing") }
        a.panesActive = a.host && activeProblems.isEmpty
        a.reasons["panes active"] = a.host ? why(activeProblems) : "the host is off"
        return a
    }

    // The records' layout (PaneRecords.swift) read back from three public events through the resolver's
    // `SLEventRecordPointer`: nil as expected, else what differs. Only the system's resolver is ever asked (a test's
    // "functions" are never called: its stand-in reader is given instead).
    static func recordsProblem(_ resolver: PrivateResolver) -> String? {
        typealias RecordPointer = @convention(c) (CGEvent) -> UnsafeRawPointer?
        guard !PrivateCalls.inTests, let p = resolver.function("SLEventRecordPointer", in: .skyLight) else { return "SLEventRecordPointer missing" }
        let pointer = unsafeBitCast(p, to: RecordPointer.self)
        let r = PaneRecords.publicRecords { event in
            pointer(event).map(PaneRecords.copy)
        }
        let problem = PaneRecords.problem(appKit: r.appKit, down: r.down, up: r.up)
        if problem == nil, let said = r.appKit.flatMap({ PaneRecords.int32($0, at: PaneRecords.lengthAt) }) { PaneRecords.length = said }
        return problem
    }

    // At launch (ShellHost.swift startHost), after PrivateCalls.check: one line.
    static func check(resolver: PrivateResolver, base: PrivateCalls.Availability) -> Availability {
        let started = Diagnostics.now()
        var a = evaluate(resolver, base: base)
        // (The records' layout, from public events: anything else and the part's off for the run.)
        if a.panesActive, let problem = recordsProblem(resolver) {
            a.panesActive = false
            a.reasons["panes active"] = "the event records' layout isn't the one checked (\(problem))"
        }
        Diagnostics.note(a.line(build: resolver.build) + " in " + Diagnostics.ms(since: started))
        return a
    }
}

// The functions, typed, behind wrappers that refuse under MARGIN_APP_TESTS and answer nil or false for anything
// they can't do. Only what the check passed is filled in.
nonisolated struct HostPrivate: @unchecked Sendable {
    typealias MainConnectionID = @convention(c) () -> UInt32
    typealias SpaceGetType = @convention(c) (UInt32, UInt64) -> Int32
    typealias OpenCompletion = @convention(block) (CFTypeRef?, Bool, CFError?) -> Void
    // (Both blocks are kept by LaunchServices and called later: @escaping, or Swift's runtime check stops the app the
    // moment one is kept: "non-escaping closure has escaped", seen 2026-11-15 on the first real hosted launch.)
    typealias OpenURLs = @convention(c) (CFArray?, CFURL, CFDictionary, @escaping OpenCompletion) -> Void
    // (code, time, info, the app's ASN, and two more nobody reads).
    typealias NoteBlock = @convention(block) (Int32, Double, CFTypeRef?, CFTypeRef?, Int32, UnsafeRawPointer?) -> Void
    typealias ScheduleNotification = @convention(c) (Int32, CFTypeRef?, DispatchQueue, @escaping NoteBlock) -> UnsafeRawPointer?
    // (id, codes added: count and list, codes removed: count and list, the app's ASN, nil).
    typealias ModifyNotification = @convention(c) (UnsafeRawPointer?, UInt32, UnsafePointer<Int32>?, UInt32, UnsafePointer<Int32>?, CFTypeRef?, CFTypeRef?) -> Int32
    typealias ASNCreateWithPid = @convention(c) (CFAllocator?, pid_t) -> Unmanaged<AnyObject>?
    // The front app: a record to a process (its serial number), the window server's front process read (two more
    // pointers given that it never writes: a callee taking fewer ignores them; one taking more never writes past them)
    // and set (window, options), a pid's serial number and back.
    typealias PostRecord = @convention(c) (UnsafePointer<ProcessSerialNumber>, UnsafePointer<UInt8>) -> Int32
    typealias RecordPointer = @convention(c) (CGEvent) -> UnsafeRawPointer?
    typealias GetFrontProcess = @convention(c) (UnsafeMutablePointer<ProcessSerialNumber>, UnsafeMutableRawPointer, UnsafeMutableRawPointer) -> Int32
    typealias SetFrontProcess = @convention(c) (UnsafePointer<ProcessSerialNumber>, UInt32, UInt32) -> Int32
    typealias ProcessForPID = @convention(c) (pid_t, UnsafeMutablePointer<ProcessSerialNumber>) -> Int32
    typealias ProcessPID = @convention(c) (UnsafePointer<ProcessSerialNumber>, UnsafeMutablePointer<pid_t>) -> Int32
    // `_SLPSSetFrontProcessWithOptions`' kCPSUserGenerated: as a person's click or ⌘-Tab makes an app the front one.
    static let userGenerated: UInt32 = 0x200
    // kCPSAllWindows: all its windows in front of the other apps', in the order they have, in one step (25 ms after, 2026-12-23).
    static let allWindows: UInt32 = 0x100
    // kCPSNoWindows: the app made the front one, its windows left where they lie (a split's window under the one beside it).
    static let noWindows: UInt32 = 0x400

    let refuses: Bool
    private var mainConnectionID: MainConnectionID?
    private var spaceGetType: SpaceGetType?
    private var openURLs: OpenURLs?
    private var keys: [String: String] = [:]
    private var schedule: ScheduleNotification?
    private var modify: ModifyNotification?
    private var asnCreate: ASNCreateWithPid?
    private var postRecord: PostRecord?
    private var recordPointer: RecordPointer?
    private var getFrontProcess: GetFrontProcess?
    private var setFrontProcess: SetFrontProcess?
    private var processForPID: ProcessForPID?
    private var processPID: ProcessPID?
    let hasPanesActive: Bool

    init(resolver: PrivateResolver, availability: HostCalls.Availability, refusing: Bool = PrivateCalls.inTests) {
        refuses = refusing
        hasPanesActive = availability.host && availability.panesActive
        guard availability.host else { return }
        func fn<T>(_ name: String, _ framework: PrivateFramework, _: T.Type) -> T? { resolver.function(name, in: framework).map { unsafeBitCast($0, to: T.self) } }
        mainConnectionID = fn("SLSMainConnectionID", .skyLight, MainConnectionID.self)
        spaceGetType = fn("SLSSpaceGetType", .skyLight, SpaceGetType.self)
        openURLs = fn("_LSOpenURLsWithCompletionHandler", .launchServices, OpenURLs.self)
        if !refusing {
            for key in HostCalls.launchKeys {
                if let p = resolver.function(key, in: .launchServices) { keys[key] = p.assumingMemoryBound(to: CFString.self).pointee as String }
            }
        }
        if availability.panesActive {
            postRecord = fn("SLPSPostEventRecordTo", .skyLight, PostRecord.self)
            recordPointer = fn("SLEventRecordPointer", .skyLight, RecordPointer.self)
            getFrontProcess = fn("SLPSGetFrontProcess", .skyLight, GetFrontProcess.self)
            setFrontProcess = fn("_SLPSSetFrontProcessWithOptions", .skyLight, SetFrontProcess.self)
            processForPID = fn("GetProcessForPID", .hiServices, ProcessForPID.self)
            processPID = fn("GetProcessPID", .hiServices, ProcessPID.self)
        }
        if availability.opens {
            schedule = fn("_LSScheduleNotificationOnQueueWithBlock", .launchServices, ScheduleNotification.self)
            modify = fn("_LSModifyNotification", .launchServices, ModifyNotification.self)
            asnCreate = fn("_LSASNCreateWithPid", .launchServices, ASNCreateWithPid.self)
        }
    }

    private func connection() -> UInt32? {
        guard !refuses, let mainConnectionID else { return nil }
        let cid = mainConnectionID()
        return cid == 0 ? nil : cid
    }

    func spaceType(_ space: UInt64) -> Int? {
        guard space > 0, let cid = connection(), let spaceGetType else { return nil }
        return Int(spaceGetType(cid, space))
    }

    // ---- the front app (PaneRecords.swift) ----

    private func serialNumber(_ pid: pid_t) -> ProcessSerialNumber? {
        guard pid > 0, !refuses, let processForPID else { return nil }
        var psn = ProcessSerialNumber()
        return processForPID(pid, &psn) == 0 ? psn : nil
    }

    // A record (PaneRecords: 0x100 bytes) to the app of `pid`. Its result: 0 taken, else the window server's error (nil:
    // not sent: no such process, refused).
    func post(_ record: [UInt8], to pid: pid_t) -> Int32? {
        guard record.count >= PaneRecords.size, let postRecord, var psn = serialNumber(pid) else { return nil }
        return record.withUnsafeBufferPointer { postRecord(&psn, $0.baseAddress!) }
    }

    // A mouse event's own record, the window server's (nil: unread).
    func record(of event: CGEvent) -> [UInt8]? { refuses ? nil : recordPointer?(event).map(PaneRecords.copy) }

    // The window server's front process (the keyboard's, the menu bar's): its pid; nil: unread.
    func frontProcess() -> pid_t? {
        guard !refuses, let getFrontProcess, let processPID else { return nil }
        var psn = ProcessSerialNumber()
        var a = (UInt64(0), UInt64(0), UInt64(0), UInt64(0)), b = a
        let read = withUnsafeMutableBytes(of: &a) { pa in withUnsafeMutableBytes(of: &b) { pb in getFrontProcess(&psn, pa.baseAddress!, pb.baseAddress!) } }
        guard read == 0 else { return nil }
        var pid: pid_t = 0
        return processPID(&psn, &pid) == 0 && pid > 0 ? pid : nil
    }

    // The app of `pid` made the window server's front process, `window` its window, as a person's click would. True: taken.
    func setFront(pid: pid_t, window: Int, options: UInt32 = HostPrivate.userGenerated) -> Bool { frontError(pid: pid, window: window, options: options) == nil }
    // Nil: taken. Else what was in the way, for the log.
    func frontError(pid: pid_t, window: Int, options: UInt32 = HostPrivate.userGenerated) -> String? {
        guard let setFrontProcess else { return "no such call" }
        guard var psn = serialNumber(pid) else { return "no such process" }
        guard let n = UInt32(exactly: window) else { return "no window of that number" }
        let code = setFrontProcess(&psn, n, options)
        return code == 0 ? nil : "error \(code)"
    }

    // The app at `url` started with no Dock icon, not activated, hidden, not in Recents, with `arguments`. Only a
    // fresh launch: an app already running is only asked to open (and keeps its Dock icon). True: asked.
    func launchDockless(_ url: URL, arguments: [String], hidden: Bool = true, done: @escaping @Sendable (Bool) -> Void) -> Bool {
        guard !refuses, let openURLs,
              let uiElement = keys["_kLSOpenOptionUIElementLaunchKey"], let activate = keys["_kLSOpenOptionActivateKey"],
              let hide = keys["_kLSOpenOptionHideKey"], let recents = keys["_kLSOpenOptionAddToRecentsKey"],
              let args = keys["_kLSOpenOptionArgumentsKey"] else { return false }
        var options: [String: Any] = [uiElement: true, activate: false, hide: hidden, recents: false]
        if !arguments.isEmpty { options[args] = arguments }
        openURLs([] as CFArray, url as CFURL, options as CFDictionary) { _, ok, _ in done(ok) }
        return true
    }

    // Opened with its Dock icon (docked.rs, 2026-11-28): the same open as `launchDockless` without the UIElement option,
    // never activated, kept hidden. A running instance started with no Dock icon is made a regular app by it at once
    // (proven on the real Mac with a test app: same process, LaunchServices' type UIElement → Foreground, AppKit's
    // full-screen check passing from the next ask); a fresh launch starts as any app does. True: asked.
    func launchDocked(_ url: URL, arguments: [String], hidden: Bool = true, done: @escaping @Sendable (Bool) -> Void) -> Bool {
        guard !refuses, let openURLs, let activate = keys["_kLSOpenOptionActivateKey"], let hide = keys["_kLSOpenOptionHideKey"],
              let recents = keys["_kLSOpenOptionAddToRecentsKey"], let args = keys["_kLSOpenOptionArgumentsKey"] else { return false }
        var options: [String: Any] = [activate: false, hide: hidden, recents: false]
        if !arguments.isEmpty { options[args] = arguments }
        openURLs([] as CFArray, url as CFURL, options as CFDictionary) { _, ok, _ in done(ok) }
        return true
    }

    // LaunchServices' notifications for one app (by its pid): every code, as the research run subscribed (0..<8192),
    // heard on the main queue. The token to stop with; nil: not listening.
    func listen(pid: pid_t, heard: @escaping @Sendable (Int32) -> Void) -> UnsafeRawPointer? {
        guard !refuses, pid > 0, let schedule, let modify, let asnCreate, let asn = asnCreate(nil, pid)?.takeRetainedValue() else { return nil }
        let block: NoteBlock = { code, _, _, _, _, _ in heard(code) }
        guard let id = schedule(-2, nil, DispatchQueue.main, block) else { return nil }
        let codes = (0..<8192).map { Int32($0) }
        let result = codes.withUnsafeBufferPointer { modify(id, UInt32($0.count), $0.baseAddress, 0, nil, asn, nil) }
        return result == 0 ? id : nil
    }

    // Every code removed again (no unschedule is used: its signature isn't known).
    func stopListening(_ id: UnsafeRawPointer, pid: pid_t) {
        guard !refuses, let modify, let asnCreate, let asn = asnCreate(nil, pid)?.takeRetainedValue() else { return }
        let codes = (0..<8192).map { Int32($0) }
        _ = codes.withUnsafeBufferPointer { modify(id, 0, nil, UInt32($0.count), $0.baseAddress, asn, nil) }
    }
}
