// macOS's private calls the host builds on (docs/PRIVATE-APIS.md lists each one with its fallback; first written for
// the profile handoff, which went with the overlay on 2026-11-16): SkyLight's freeze (SLSNewTransition and its
// reveal: the host's first full screen), its Space reads, a private Space per parked hosted window, the
// window-management bridge that moves another process's window between Spaces, a window's model bounds, and a
// full-screen Space's reserved edges, which make macOS size a hosted window to the page's place in Margin's layout.
// The host's own calls beyond these are HostCalls.swift's.
//
// - Checked at launch (PrivateCalls.check, from AppDelegate.startShell before
//   the shell starts): each function looked up with dlsym, each class with
//   NSClassFromString, each selector with instancesRespond(to:) and its type
//   encoding against the one recorded on macOS 27.2 (26B123). Anything missing
//   or changed turns that part off, with one log line and no notice: without
//   the Space reads, parking, the slot or geometry nothing is hosted
//   (HostCalls.evaluate); without the freeze the first full screen shows.
// - The rule: no private call without a fallback and a launch check, and
//   nothing checked that nothing calls (a call going away in an update would
//   turn hosting off for nothing).
// - Every Copy function is declared as returning Unmanaged<CFArray>?: nil
//   reads as "unknown", never a crash.
// - Tests never call a real private function and never freeze the screen.
//   The real resolver is made only in Shell.forApp(); it, and every wrapper
//   here, refuses to run when MARGIN_APP_TESTS is set (tools/app-tests/run.sh
//   sets it). A test gives a fake resolver whose "functions" are its own.
// - The log holds names, counts and results only.

import AppKit
import ObjectiveC

nonisolated enum PrivateFramework: String, CaseIterable, Sendable {
    case skyLight = "SkyLight.framework"
    case windowManagement = "WindowManagement.framework"
    // Public, but the host's calls in it are private (HostCalls.swift): its no-Dock launch and its notifications.
    case launchServices = "LaunchServices.framework"
    // Public, its process calls deprecated (unavailable in Swift): a pid's process serial number and back, for the panes
    // kept active (HostCalls.swift, PaneRecords.swift).
    case hiServices = "HIServices.framework"

    var path: String {
        switch self {
        case .skyLight: return "/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight"
        case .windowManagement: return "/System/Library/PrivateFrameworks/WindowManagement.framework/WindowManagement"
        case .launchServices: return "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/LaunchServices"
        case .hiServices: return "/System/Library/Frameworks/ApplicationServices.framework/Frameworks/HIServices.framework/HIServices"
        }
    }
}

// Where the private calls come from: the system's (RealPrivateResolver), or a test's fake.
nonisolated protocol PrivateResolver: Sendable {
    var version: String { get } // "27.2"
    var build: String? { get } // kern.osversion, "26B123"
    func open(_ framework: PrivateFramework) -> Bool
    func function(_ name: String, in framework: PrivateFramework) -> UnsafeRawPointer?
    func objcClass(_ name: String) -> AnyClass?
    func responds(_ className: String, _ selector: String) -> Bool
    func typeEncoding(_ className: String, _ selector: String) -> String?
    func implementation(_ className: String, _ selector: String) -> UnsafeRawPointer?
}

enum PrivateCalls {
    // Set by tools/app-tests/run.sh for every test binary.
    nonisolated static var inTests: Bool { ProcessInfo.processInfo.environment["MARGIN_APP_TESTS"] != nil }

    // The macOS build last checked: a change adds one log line.
    nonisolated static let buildKey = "MarginPrivateCallsBuild"

    // ---- what's checked ----
    nonisolated static let freezeFunctions = ["SLSMainConnectionID", "SLSNewTransition", "SLSInvokeTransition", "SLSReleaseTransition"]
    nonisolated static let spaceFunctions = ["SLSMainConnectionID", "SLSCopySpacesForWindows", "SLSCopyManagedDisplaySpaces"]
    nonisolated static let geometryFunctions = ["SLSMainConnectionID", "SLSGetWindowBounds"]
    nonisolated static let parkFunctions = ["SLSSpaceCreate", "SLSSpaceDestroy"] // and the Space reads, to verify
    // The slot: a full-screen Space's reserved edges set, and its values read back to verify.
    nonisolated static let slotFunctions = ["SLSMainConnectionID", "SLSSpaceSetEdgeReservation", "SLSSpaceCopyValues"]
    // The quick window's bar kept on its window through Stage Manager's springs (QuickBar.swift): the window's transform
    // as the window server composes it (read of another app's window) and a transform set on Margin's own bar.
    nonisolated static let followFunctions = ["SLSMainConnectionID", "SLSGetCatenatedWindowTransform", "SLSSetWindowTransform"]
    // A window's own corners as the window server draws them (its rounded hole in Margin's page area: a window-mode app's
    // window, MarginWindowController `hostedCorners`): read through a window query's iterator. Read only.
    nonisolated static let cornerFunctions = ["SLSMainConnectionID", "SLSWindowQueryWindows", "SLSWindowQueryResultCopyWindows", "SLSWindowIteratorAdvance", "SLSWindowIteratorGetCornerRadii"]
    // Whether a window is ordered in (drawn on some Space) or ordered out (drawn nowhere, whatever Spaces it's listed in):
    // a window its app closed but keeps listed (FaceTime's, a UIKit app's, 2026-12-07: ordered out, still in its
    // Desktop), a spare never shown. Read only.
    nonisolated static let orderFunctions = ["SLSMainConnectionID", "SLSWindowIsOrderedIn"]
    nonisolated static let associationFunctions = ["SLSMainConnectionID", "SLSCopyAssociatedWindows"]
    nonisolated static var functions: [String] { var seen = Set<String>(); return (freezeFunctions + spaceFunctions + parkFunctions + geometryFunctions + slotFunctions + followFunctions + cornerFunctions + orderFunctions + associationFunctions).filter { seen.insert($0).inserted } }

    // The bridge's one operation the host uses: a window into a Space, out of every other.
    nonisolated static let addRemoveClass = "SLSBridgedSpaceAddWindowsAndRemoveFromSpacesOperation"
    nonisolated static let classes = [addRemoveClass]
    nonisolated static let initAddRemove = "initWithSpaceID:windows:options:"
    nonisolated static let perform = "performWithWMBridgeDelegate"

    nonisolated struct Selector: Equatable, Sendable {
        var className: String
        var name: String
        var encoding: String // as macOS 27.2 (26B123) has it
        var label: String { "\(className) -\(name)" }
    }
    // Read on a real Mac with method_getTypeEncoding (macOS 27.2, 26B123). The perform selector is
    // SkyLight's own (implemented in SkyLight).
    nonisolated static let selectors = [
        Selector(className: addRemoveClass, name: initAddRemove, encoding: "@36@0:8Q16@24I32"), // (UInt64 space, NSArray windows, UInt32 options)
        Selector(className: addRemoveClass, name: perform, encoding: "v16@0:8"),
    ]

    nonisolated struct Availability: Equatable, Sendable {
        var freeze = false // the freeze and its reveal
        var spaces = false // the Space reads (a window's Spaces, each display's Spaces)
        var geometry = false // untransformed window geometry, independent of Mission Control presentation
        var park = false // the private Spaces and the bridge (needs spaces)
        var slot = false // a full-screen Space's reserved edges (needs spaces, to know a window's Space, and geometry, to verify)
        var follow = false // a quick window's bar following its window's springs (its transform read, the bar's set)
        var corners = false // a window's own corners read (a window-mode app's hole rounded as its window is)
        var order = false // whether a window is ordered in, read (a closed window its app keeps listed told from a live one)
        var associations = false // read the window group before moving an unmatched strip
        var missing: [String] = [] // frameworks, functions, classes and "Class -selector"
        var mismatched: [String] = [] // "Class -selector" whose type encoding changed
        var reasons: [String: String] = [:] // "freeze", "spaces", "park": why it's off
        var functionsFound = 0, functionsTotal = 0
        var classesFound = 0, classesTotal = 0
        var selectorsFound = 0, selectorsTotal = 0
        static let off = Availability()

        // The launch line.
        func line(version: String, build: String?) -> String {
            func part(_ name: String, _ on: Bool) -> String { on ? "\(name) ok" : "\(name) off: \(reasons[name] ?? "not checked")" }
            let encodings = mismatched.isEmpty ? "encodings ok" : "\(mismatched.count) encoding\(mismatched.count == 1 ? "" : "s") changed"
            return "private calls on macOS \(version) (\(build ?? "build unknown")): \(part("freeze", freeze)), \(part("spaces", spaces)), \(part("park", park)), \(part("geometry", geometry)) "
                + "(\(functionsFound)/\(functionsTotal) functions, \(classesFound)/\(classesTotal) classes, \(selectorsFound)/\(selectorsTotal) selectors, \(encodings)); \(part("slot", slot)), \(part("follow", follow)), \(part("corners", corners)), \(part("order", order)), \(part("associations", associations))"
        }
    }

    // What the resolver has, with no logging and no record (the tests' entry).
    nonisolated static func evaluate(_ resolver: PrivateResolver) -> Availability {
        var a = Availability()
        var missing: [String] = []
        func lack(_ name: String) { if !missing.contains(name) { missing.append(name) } }

        let sky = resolver.open(.skyLight)
        let wm = resolver.open(.windowManagement)
        if !sky { lack(PrivateFramework.skyLight.rawValue) }
        if !wm { lack(PrivateFramework.windowManagement.rawValue) }

        var found = Set<String>()
        for name in functions {
            if sky, resolver.function(name, in: .skyLight) != nil { found.insert(name) } else if sky { lack(name) }
        }
        a.functionsTotal = functions.count
        a.functionsFound = found.count

        var classFound = Set<String>()
        for name in classes {
            if sky, resolver.objcClass(name) != nil { classFound.insert(name) } else if sky { lack(name) }
        }
        a.classesTotal = classes.count
        a.classesFound = classFound.count

        var selectorProblems: [String] = []
        a.selectorsTotal = selectors.count
        for s in selectors where classFound.contains(s.className) {
            guard resolver.responds(s.className, s.name) else { lack(s.label); selectorProblems.append("-\(s.name) missing"); continue }
            a.selectorsFound += 1
            let got = resolver.typeEncoding(s.className, s.name)
            if got != s.encoding {
                a.mismatched.append(s.label)
                selectorProblems.append("-\(s.name) encoding changed (\(got ?? "none"), expected \(s.encoding))")
            }
        }
        a.missing = missing

        // Why each part is off: the first few of its own problems.
        func why(_ problems: [String]) -> String? {
            guard !problems.isEmpty else { return nil }
            let shown = problems.prefix(2).joined(separator: ", ")
            return problems.count > 2 ? "\(shown) and \(problems.count - 2) more" : shown
        }
        let skyProblem = sky ? [] : ["SkyLight.framework didn't open"]
        let freezeProblems = skyProblem + freezeFunctions.filter { sky && !found.contains($0) }.map { "\($0) missing" }
        let geometryProblems = skyProblem + geometryFunctions.filter { sky && !found.contains($0) }.map { "\($0) missing" }
        let spaceProblems = skyProblem + spaceFunctions.filter { sky && !found.contains($0) }.map { "\($0) missing" }
        var parkProblems = skyProblem + (wm ? [] : ["WindowManagement.framework didn't open"])
        parkProblems += parkFunctions.filter { sky && !found.contains($0) }.map { "\($0) missing" }
        parkProblems += classes.filter { sky && !classFound.contains($0) }.map { "\($0) missing" }
        parkProblems += selectorProblems
        if spaceProblems.isEmpty == false, parkProblems.isEmpty { parkProblems = ["the Space reads are off"] }
        var slotProblems = skyProblem + slotFunctions.filter { sky && !found.contains($0) }.map { "\($0) missing" }
        if slotProblems.isEmpty, !spaceProblems.isEmpty { slotProblems = ["the Space reads are off"] }
        if slotProblems.isEmpty, !geometryProblems.isEmpty { slotProblems = ["model geometry is off"] }

        a.geometry = geometryProblems.isEmpty
        a.reasons["geometry"] = why(geometryProblems)
        a.freeze = freezeProblems.isEmpty
        a.spaces = spaceProblems.isEmpty
        a.park = a.spaces && parkProblems.isEmpty
        a.reasons["freeze"] = why(freezeProblems)
        a.reasons["spaces"] = why(spaceProblems)
        a.reasons["park"] = why(parkProblems)
        a.slot = slotProblems.isEmpty
        a.reasons["slot"] = why(slotProblems)
        let followProblems = skyProblem + followFunctions.filter { sky && !found.contains($0) }.map { "\($0) missing" }
        a.follow = followProblems.isEmpty
        a.reasons["follow"] = why(followProblems)
        let cornerProblems = skyProblem + cornerFunctions.filter { sky && !found.contains($0) }.map { "\($0) missing" }
        a.corners = cornerProblems.isEmpty
        a.reasons["corners"] = why(cornerProblems)
        let orderProblems = skyProblem + orderFunctions.filter { sky && !found.contains($0) }.map { "\($0) missing" }
        a.order = orderProblems.isEmpty
        a.reasons["order"] = why(orderProblems)
        let associationProblems = skyProblem + associationFunctions.filter { sky && !found.contains($0) }.map { "\($0) missing" }
        a.associations = associationProblems.isEmpty
        a.reasons["associations"] = why(associationProblems)
        return a
    }

    // The macOS build against the last one checked; the line to log when it's new or changed.
    // Every launch checks everything anyway: this only says why the results may differ.
    nonisolated static func noteBuild(_ build: String?, defaults: UserDefaults) -> String? {
        guard let build else { return "private calls: the macOS build didn't read (kern.osversion)" }
        let last = defaults.string(forKey: buildKey)
        guard last != build else { return nil }
        defaults.set(build, forKey: buildKey)
        guard let last else { return "private calls: first check on macOS build \(build)" }
        return "private calls: macOS build changed from \(last) to \(build): private calls checked again"
    }

    // At launch (AppDelegate.startShell, through Shell.checkPrivateCalls): what's there, logged.
    // defaults: where the build is kept (nil: not kept, a harness).
    static func check(resolver: PrivateResolver, defaults: UserDefaults?) -> Availability {
        let started = Diagnostics.now()
        if let defaults, let line = noteBuild(resolver.build, defaults: defaults) { Diagnostics.note(line) }
        let a = evaluate(resolver)
        Diagnostics.note(a.line(version: resolver.version, build: resolver.build) + " in " + Diagnostics.ms(since: started))
        return a
    }
}

// The system's: dlopen, dlsym and the Objective-C runtime. Made only in Shell.forApp(). Under
// MARGIN_APP_TESTS it opens nothing and finds nothing, so a test that made one by mistake still
// can't reach a real function.
nonisolated final class RealPrivateResolver: PrivateResolver {
    private let refused: Bool
    // dlopen's handles, kept for the life of the app (never dlclosed: the functions are kept too).
    nonisolated(unsafe) private let handles: [PrivateFramework: UnsafeMutableRawPointer]

    init() {
        refused = PrivateCalls.inTests
        var handles: [PrivateFramework: UnsafeMutableRawPointer] = [:]
        if !refused {
            for framework in PrivateFramework.allCases { handles[framework] = dlopen(framework.path, RTLD_LAZY) }
        }
        self.handles = handles
    }

    var version: String {
        let v = ProcessInfo.processInfo.operatingSystemVersion
        return v.patchVersion == 0 ? "\(v.majorVersion).\(v.minorVersion)" : "\(v.majorVersion).\(v.minorVersion).\(v.patchVersion)"
    }

    var build: String? {
        var size = 0
        guard sysctlbyname("kern.osversion", nil, &size, nil, 0) == 0, size > 0 else { return nil }
        var bytes = [CChar](repeating: 0, count: size)
        guard sysctlbyname("kern.osversion", &bytes, &size, nil, 0) == 0 else { return nil }
        return String(decoding: bytes.prefix { $0 != 0 }.map { UInt8(bitPattern: $0) }, as: UTF8.self)
    }

    func open(_ framework: PrivateFramework) -> Bool { !refused && handles[framework] != nil }

    func function(_ name: String, in framework: PrivateFramework) -> UnsafeRawPointer? {
        guard !refused, let handle = handles[framework], let symbol = dlsym(handle, name) else { return nil }
        return UnsafeRawPointer(symbol)
    }

    func objcClass(_ name: String) -> AnyClass? { refused ? nil : NSClassFromString(name) }

    func responds(_ className: String, _ selector: String) -> Bool {
        guard let cls = objcClass(className) as? NSObject.Type else { return false }
        return cls.instancesRespond(to: NSSelectorFromString(selector))
    }

    func typeEncoding(_ className: String, _ selector: String) -> String? {
        guard let cls = objcClass(className), let method = class_getInstanceMethod(cls, NSSelectorFromString(selector)),
              let encoding = method_getTypeEncoding(method) else { return nil }
        return String(cString: encoding)
    }

    func implementation(_ className: String, _ selector: String) -> UnsafeRawPointer? {
        guard let cls = objcClass(className), let method = class_getInstanceMethod(cls, NSSelectorFromString(selector)) else { return nil }
        return unsafeBitCast(method_getImplementation(method), to: UnsafeRawPointer.self)
    }
}

// SLSNewTransition's spec: version 0, type 1 (the whole screen held still), as every lab ran it.
nonisolated struct TransitionSpec {
    var version: UInt32 = 0
    var type: UInt32 = 1
    var option: UInt32 = 0
    var window: UInt32 = 0
    var color: UnsafeMutablePointer<Float>? = nil
}

// The functions, typed, behind wrappers that refuse under MARGIN_APP_TESTS and return nil (or
// false) for anything they can't do. Only the parts the launch check passed are filled in: the
// bridge's initializer is never called with an encoding that changed. The freezer (Freezer.swift),
// the Space reads and bridge (SpaceReads.swift) and the slot (SlotEdges.swift) are built on these.
// Nonisolated: the freezer's watchdog reveals from its own queue.
nonisolated struct SkyLight: @unchecked Sendable {
    typealias MainConnectionID = @convention(c) () -> UInt32
    typealias NewTransition = @convention(c) (UInt32, UnsafeRawPointer, UnsafeMutablePointer<Int32>) -> Int32
    typealias InvokeTransition = @convention(c) (UInt32, Int32, Float) -> Int32
    typealias ReleaseTransition = @convention(c) (UInt32, Int32) -> Int32
    typealias GetWindowBounds = @convention(c) (UInt32, UInt32, UnsafeMutablePointer<CGRect>) -> Int32
    typealias CopySpacesForWindows = @convention(c) (UInt32, Int32, CFArray) -> Unmanaged<CFArray>?
    typealias CopyManagedDisplaySpaces = @convention(c) (UInt32) -> Unmanaged<CFArray>?
    typealias SpaceCreate = @convention(c) (UInt32, Int32, CFDictionary?) -> UInt64
    typealias ProcessAssignToSpace = @convention(c) (UInt32, pid_t, UInt64) -> Int32
    typealias SpaceDestroy = @convention(c) (UInt32, UInt64) -> Void
    // (connection, Space, edge mask, left, right, top, bottom): mask bits 1 left, 2 top, 4 right,
    // 8 bottom. Returns nothing; the Space's values and the window's bounds are the check.
    typealias SpaceSetEdgeReservation = @convention(c) (UInt32, UInt64, UInt64, Double, Double, Double, Double) -> Void
    typealias SpaceCopyValues = @convention(c) (UInt32, UInt64) -> Unmanaged<CFDictionary>?
    // A window's transform as the window server composes it (its own and what's applied over it: Stage Manager's springs
    // and strip), screen to window; and a transform set on one of Margin's own windows (screen to window).
    typealias GetCatenatedWindowTransform = @convention(c) (UInt32, UInt32, UnsafeMutablePointer<CGAffineTransform>) -> Int32
    typealias SetWindowTransform = @convention(c) (UInt32, UInt32, CGAffineTransform) -> Int32
    // A window query (connection, the windows as numbers, how many), its result's iterator, a step of it (false: no more),
    // and the window it's at's corner radii: its top corners', then its bottom ones' (macOS 27.2: 16 a titled window's,
    // 0 a borderless or full-screen one's).
    typealias WindowQueryWindows = @convention(c) (UInt32, CFArray, UInt32) -> Unmanaged<CFTypeRef>?
    typealias WindowQueryResultCopyWindows = @convention(c) (CFTypeRef) -> Unmanaged<CFTypeRef>?
    typealias WindowIteratorAdvance = @convention(c) (CFTypeRef) -> Bool
    typealias WindowIteratorGetCornerRadii = @convention(c) (CFTypeRef) -> CGSize
    // (connection, window, out: whether it's ordered in) -> its error (0: read).
    typealias WindowIsOrderedIn = @convention(c) (UInt32, UInt32, UnsafeMutablePointer<Bool>) -> Int32
    typealias CopyAssociatedWindows = @convention(c) (UInt32, UInt32) -> Unmanaged<CFArray>?
    // The receiver goes in as a raw pointer: init consumes the object alloc made and may return
    // another, so Swift must never retain or release it. The result is +1 (an init's).
    typealias InitAddRemove = @convention(c) (UnsafeMutableRawPointer, ObjectiveC.Selector, UInt64, NSArray, UInt32) -> Unmanaged<AnyObject>?
    typealias Perform = @convention(c) (AnyObject, ObjectiveC.Selector) -> Void

    let refuses: Bool
    private let canPark: Bool
    private var mainConnectionID: MainConnectionID?
    private var newTransition: NewTransition?
    private var invokeTransition: InvokeTransition?
    private var releaseTransition: ReleaseTransition?
    private var getWindowBounds: GetWindowBounds?
    private var copySpacesForWindows: CopySpacesForWindows?
    private var copyManagedDisplaySpaces: CopyManagedDisplaySpaces?
    private var spaceCreate: SpaceCreate?
    private var processAssignToSpace: ProcessAssignToSpace?
    private var spaceDestroy: SpaceDestroy?
    private var spaceSetEdgeReservation: SpaceSetEdgeReservation?
    private var spaceCopyValues: SpaceCopyValues?
    private var getCatenatedWindowTransform: GetCatenatedWindowTransform?
    private var setWindowTransform: SetWindowTransform?
    private var windowQueryWindows: WindowQueryWindows?
    private var windowQueryResultCopyWindows: WindowQueryResultCopyWindows?
    private var windowIteratorAdvance: WindowIteratorAdvance?
    private var windowIteratorGetCornerRadii: WindowIteratorGetCornerRadii?
    private var windowIsOrderedIn: WindowIsOrderedIn?
    private var copyAssociatedWindows: CopyAssociatedWindows?
    let canFollow: Bool
    private var addRemoveClass: AnyClass?
    private var initAddRemove: InitAddRemove?
    private var performAddRemove: Perform?
    // The bridge's operations are asynchronous (SLSAsynchronousBridgedWindowManagementOperation):
    // each is kept alive long after its step is verified or given up, as the labs (which never
    // released them) did. Never by count: a burst (quit's returns) mustn't release one in flight.
    private let kept = KeptOperations()

    // refusing: always true under MARGIN_APP_TESTS, except in the test that checks the wrappers
    // against its own fake functions.
    init(resolver: PrivateResolver, availability: PrivateCalls.Availability, refusing: Bool = PrivateCalls.inTests) {
        refuses = refusing
        canPark = availability.park
        canFollow = availability.follow
        func fn<T>(_ name: String, _: T.Type) -> T? { resolver.function(name, in: .skyLight).map { unsafeBitCast($0, to: T.self) } }
        func imp<T>(_ cls: String, _ sel: String, _: T.Type) -> T? { resolver.implementation(cls, sel).map { unsafeBitCast($0, to: T.self) } }
        if availability.freeze || availability.spaces || availability.geometry || availability.slot || availability.follow || availability.corners || availability.order || availability.associations { mainConnectionID = fn("SLSMainConnectionID", MainConnectionID.self) }
        if availability.associations { copyAssociatedWindows = fn("SLSCopyAssociatedWindows", CopyAssociatedWindows.self) }
        if availability.follow {
            getCatenatedWindowTransform = fn("SLSGetCatenatedWindowTransform", GetCatenatedWindowTransform.self)
            setWindowTransform = fn("SLSSetWindowTransform", SetWindowTransform.self)
        }
        if availability.geometry { getWindowBounds = fn("SLSGetWindowBounds", GetWindowBounds.self) }
        if availability.order { windowIsOrderedIn = fn("SLSWindowIsOrderedIn", WindowIsOrderedIn.self) }
        if availability.corners {
            windowQueryWindows = fn("SLSWindowQueryWindows", WindowQueryWindows.self)
            windowQueryResultCopyWindows = fn("SLSWindowQueryResultCopyWindows", WindowQueryResultCopyWindows.self)
            windowIteratorAdvance = fn("SLSWindowIteratorAdvance", WindowIteratorAdvance.self)
            windowIteratorGetCornerRadii = fn("SLSWindowIteratorGetCornerRadii", WindowIteratorGetCornerRadii.self)
        }
        if availability.freeze {
            newTransition = fn("SLSNewTransition", NewTransition.self)
            invokeTransition = fn("SLSInvokeTransition", InvokeTransition.self)
            releaseTransition = fn("SLSReleaseTransition", ReleaseTransition.self)
        }
        if availability.spaces {
            processAssignToSpace = fn("SLSProcessAssignToSpace", ProcessAssignToSpace.self)
            copySpacesForWindows = fn("SLSCopySpacesForWindows", CopySpacesForWindows.self)
            copyManagedDisplaySpaces = fn("SLSCopyManagedDisplaySpaces", CopyManagedDisplaySpaces.self)
        }
        if availability.park {
            spaceCreate = fn("SLSSpaceCreate", SpaceCreate.self)
            spaceDestroy = fn("SLSSpaceDestroy", SpaceDestroy.self)
        }
        if availability.slot {
            spaceSetEdgeReservation = fn("SLSSpaceSetEdgeReservation", SpaceSetEdgeReservation.self)
            spaceCopyValues = fn("SLSSpaceCopyValues", SpaceCopyValues.self)
        }
        if availability.park {
            addRemoveClass = resolver.objcClass(PrivateCalls.addRemoveClass)
            initAddRemove = imp(PrivateCalls.addRemoveClass, PrivateCalls.initAddRemove, InitAddRemove.self)
            performAddRemove = imp(PrivateCalls.addRemoveClass, PrivateCalls.perform, Perform.self)
        }
    }

    private func connection() -> UInt32? {
        guard !refuses, let mainConnectionID else { return nil }
        return mainConnectionID()
    }

    // WindowServer's model bounds, not CGWindowList's animated/presentation rectangle. Read only.
    func modelBounds(of window: Int) -> CGRect? {
        guard let cid = connection(), cid != 0, let getWindowBounds,
              let id = UInt32(exactly: window), id > 0 else { return nil }
        var bounds = CGRect.zero
        guard getWindowBounds(cid, id, &bounds) == 0,
              [bounds.minX, bounds.minY, bounds.width, bounds.height].allSatisfy(\.isFinite),
              bounds.width > 0, bounds.height > 0 else { return nil }
        return bounds
    }

    // Whether a window is ordered in (drawn on some Space; false: ordered out, drawn nowhere whatever Spaces it's listed
    // in; nil: unread, or gone). Read only; nothing is asked of its app.
    func orderedIn(_ window: Int) -> Bool? {
        guard let id = UInt32(exactly: window), id > 0, let cid = connection(), cid != 0, let windowIsOrderedIn else { return nil }
        var on = false
        return windowIsOrderedIn(cid, id, &on) == 0 ? on : nil
    }

    // A group includes the queried window itself. Reject partial or malformed results.
    func associatedWindows(_ window: Int) -> [Int]? {
        guard let id = UInt32(exactly: window), id > 0, let copyAssociatedWindows, let cid = connection(), cid != 0,
              let list = copyAssociatedWindows(cid, id)?.takeRetainedValue() as? [NSNumber] else { return nil }
        var ids: [Int] = []
        for number in list {
            guard CFGetTypeID(number) != CFBooleanGetTypeID(), let n = UInt32(exactly: number), n > 0 else { return nil }
            ids.append(Int(n))
        }
        return ids.contains(window) ? ids : nil
    }

    // A window's own corners as the window server draws them (top-left, top-right, bottom-right, bottom-left; nil:
    // unknown). Read only; nothing is asked of its app. Anything but finite radii from 0 to half its shorter side is unknown.
    func cornerRadii(of window: Int) -> [CGFloat]? {
        guard let id = UInt32(exactly: window), id > 0, let cid = connection(), cid != 0, let windowQueryWindows, let windowQueryResultCopyWindows,
              let windowIteratorAdvance, let windowIteratorGetCornerRadii,
              let query = windowQueryWindows(cid, [NSNumber(value: id)] as CFArray, 1)?.takeRetainedValue(),
              let windows = windowQueryResultCopyWindows(query)?.takeRetainedValue(), windowIteratorAdvance(windows) else { return nil }
        let r = windowIteratorGetCornerRadii(windows)
        guard [r.width, r.height].allSatisfy({ $0.isFinite && $0 >= 0 && $0 <= 200 }) else { return nil }
        return [r.width, r.width, r.height, r.height]
    }

    // ---- a quick window's bar (QuickBar.swift) ----

    // Another app's window's transform as composed (nil: unknown). Read only; nothing is asked of its app.
    func composedTransform(of window: Int) -> CGAffineTransform? {
        guard let cid = connection(), cid != 0, let getCatenatedWindowTransform, let id = UInt32(exactly: window), id > 0 else { return nil }
        var t = CGAffineTransform.identity
        guard getCatenatedWindowTransform(cid, id, &t) == 0, [t.a, t.b, t.c, t.d, t.tx, t.ty].allSatisfy(\.isFinite) else { return nil }
        return t
    }

    // A transform (screen to window) on one of Margin's own windows: where it's drawn and at what scale. True: taken.
    func setTransform(_ t: CGAffineTransform, ofOwn window: Int) -> Bool {
        guard [t.a, t.b, t.c, t.d, t.tx, t.ty].allSatisfy(\.isFinite), t.a != 0, t.d != 0,
              let cid = connection(), cid != 0, let setWindowTransform, let id = UInt32(exactly: window), id > 0 else { return false }
        return setWindowTransform(cid, id, t) == 0
    }

    // ---- the freeze ----

    // SLSNewTransition: the result (0 is a freeze) and its handle.
    func freeze() -> (result: Int32, handle: Int32)? {
        guard let cid = connection(), let newTransition else { return nil }
        var spec = TransitionSpec()
        var handle: Int32 = 0
        let result = withUnsafePointer(to: &spec) { newTransition(cid, UnsafeRawPointer($0), &handle) }
        return (result, handle)
    }

    // SLSInvokeTransition with no animation: the result (0 is revealed).
    func reveal(_ handle: Int32) -> Int32? {
        guard let cid = connection(), let invokeTransition else { return nil }
        return invokeTransition(cid, handle, 0)
    }

    // SLSReleaseTransition: only after a reveal that failed.
    func release(_ handle: Int32) -> Int32? {
        guard let cid = connection(), let releaseTransition else { return nil }
        return releaseTransition(cid, handle)
    }

    // ---- the Space reads (nil: unknown) ----

    // Each window's Spaces (mask 7: every kind, as the labs read them). An empty list is a real
    // answer (in no user Space); nil is unknown.
    func spaces(forWindows windows: [UInt32], mask: Int32 = 7) -> [UInt64]? {
        guard let cid = connection(), let copySpacesForWindows else { return nil }
        guard let list = copySpacesForWindows(cid, mask, windows.map { NSNumber(value: $0) } as CFArray)?.takeRetainedValue() else { return nil }
        guard let numbers = list as? [NSNumber] else { return nil }
        return numbers.map(\.uint64Value)
    }

    // Each display's Spaces, as SkyLight gives them ("Display Identifier", "Spaces" with "id64"
    // and "type", "Current Space"). SpaceReads.swift reads them.
    func managedDisplaySpaces() -> [[String: Any]]? {
        guard let cid = connection(), let copyManagedDisplaySpaces else { return nil }
        return copyManagedDisplaySpaces(cid)?.takeRetainedValue() as? [[String: Any]]
    }

    // ---- the slot: a full-screen Space's reserved edges ----

    // All four edges at once (mask 15), in whole points from the Space's own edges: the window
    // manager lays the Space's tile out again and the app sizes its full-screen window to it.
    // Zeros give the whole Space back. Any process may set another app's Space (no ownership, no
    // permission), and the reservation outlives the process that set it. True means it was sent.
    func reserveEdges(of space: UInt64, left: Double, right: Double, top: Double, bottom: Double) -> Bool {
        guard space > 0, [left, right, top, bottom].allSatisfy({ $0.isFinite && $0 >= 0 }),
              let cid = connection(), cid != 0, let spaceSetEdgeReservation else { return false }
        spaceSetEdgeReservation(cid, space, 15, left.rounded(), right.rounded(), top.rounded(), bottom.rounded())
        return true // sent; reservedEdges(of:) and the window's bounds are the caller's check
    }

    // What a full-screen Space reserves now ("TileLayoutManager" → "ReservedArea"); nil: unknown,
    // or not a Space that lays tiles out (a Desktop has no layout manager).
    func reservedEdges(of space: UInt64) -> (left: Double, right: Double, top: Double, bottom: Double)? {
        guard space > 0, let cid = connection(), cid != 0, let spaceCopyValues,
              let values = spaceCopyValues(cid, space)?.takeRetainedValue() as? [String: Any],
              let manager = values["TileLayoutManager"] as? [String: Any],
              let area = manager["ReservedArea"] as? [String: Any] else { return nil }
        func edge(_ key: String) -> Double? { (area[key] as? NSNumber)?.doubleValue }
        guard let left = edge("Left"), let right = edge("Right"), let top = edge("Top"), let bottom = edge("Bottom"),
              [left, right, top, bottom].allSatisfy(\.isFinite) else { return nil }
        return (left, right, top, bottom)
    }

    // ---- private Spaces and the bridge (a hosted window parked, or moved into Margin's Space) ----

    // A new private Space (SLSSpaceCreate(cid, 1, nil), as the labs made it); nil when it's 0.
    func createSpace() -> UInt64? {
        guard canPark, let cid = connection(), let spaceCreate else { return nil }
        let space = spaceCreate(cid, 1, nil)
        return space == 0 ? nil : space
    }

    // SLSSpaceDestroy returns nothing: true means it was called.
    func destroySpace(_ space: UInt64) -> Bool {
        guard canPark, let cid = connection(), let spaceDestroy else { return false }
        spaceDestroy(cid, space)
        return true
    }

    // This moves the whole launch, including future windows. A zero return
    // only acknowledges submission. The caller verifies the window's Space.
    func assignProcess(_ pid: pid_t, to space: UInt64) -> Bool {
        guard pid > 1, pid != getpid(), space != 0, let cid = connection(), cid != 0,
              let processAssignToSpace else { return false }
        return processAssignToSpace(cid, pid, space) == 0
    }

    // The windows into `space`, out of the Spaces they were in (options 7, as every lab parked).
    // True means it was sent; whether it landed is the caller's to verify.
    func bridgeAdd(windows: [UInt32], toSpace space: UInt64, options: UInt32 = 7) -> Bool {
        guard !refuses, let initAddRemove, let performAddRemove, let raw = alloc(addRemoveClass) else { return false }
        guard let op = initAddRemove(raw, NSSelectorFromString(PrivateCalls.initAddRemove), space, windows.map { NSNumber(value: $0) } as NSArray, options)?.takeRetainedValue() else { return false }
        performAddRemove(op, NSSelectorFromString(PrivateCalls.perform))
        kept.keep(op)
        return true
    }

    // +alloc's object, +1, handed to an init that consumes it.
    private func alloc(_ cls: AnyClass?) -> UnsafeMutableRawPointer? {
        guard let cls = cls as? NSObject.Type, let made = cls.perform(NSSelectorFromString("alloc")) else { return nil }
        return made.toOpaque()
    }
}

// Each op held for `keepFor` after it was sent: far past its step's end (two tries of 300 ms), so
// none is released while SkyLight may still carry it out, however many are sent at once. Older
// ones go as new ones come; what releasing one mid-flight would do was never tried.
nonisolated final class KeptOperations: @unchecked Sendable {
    static let keepFor: TimeInterval = 10
    private let lock = NSLock()
    private let keepFor: TimeInterval
    private let now: @Sendable () -> TimeInterval
    private var operations: [(op: AnyObject, at: TimeInterval)] = []

    init(keepFor: TimeInterval = KeptOperations.keepFor, now: @escaping @Sendable () -> TimeInterval = { ProcessInfo.processInfo.systemUptime }) {
        self.keepFor = keepFor
        self.now = now
    }

    var count: Int {
        lock.lock()
        defer { lock.unlock() }
        return operations.count
    }

    func keep(_ op: AnyObject) {
        let at = now()
        lock.lock()
        operations.removeAll { at - $0.at >= keepFor }
        operations.append((op, at))
        lock.unlock()
    }
}
