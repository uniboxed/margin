// macOS's private calls (PrivateCalls.swift), part of tests.swift's run, against
// a fake resolver whose "functions" are this file's own (no real private
// function is ever called here, and nothing freezes the screen): the launch
// check's availability for each missing framework and function,
// the macOS build kept in a test's own defaults, the launch line, the
// wrappers refusing under MARGIN_APP_TESTS (which run.sh sets), a nil Copy
// result read as unknown, and the real resolver finding nothing in a test.
import AppKit
import Foundation
import ObjectiveC

// What the fake functions were called with, in order.
nonisolated(unsafe) var fakeSkyCalls: [String] = []
nonisolated(unsafe) var fakeModelAnswer = CGRect(x: 10, y: 20, width: 900, height: 700)
nonisolated(unsafe) var fakeModelResult: Int32 = 0
nonisolated(unsafe) var fakeCopyAnswer: Int = 0 // 0 a list, 1 nil, 2 not numbers

nonisolated(unsafe) var fakeConnection: UInt32 = 42
let fakeMainConnection: SkyLight.MainConnectionID = { fakeSkyCalls.append("cid"); return fakeConnection }
let fakeNewTransition: SkyLight.NewTransition = { cid, spec, handle in
    let s = spec.load(as: TransitionSpec.self)
    fakeSkyCalls.append("new \(cid) v\(s.version) t\(s.type) o\(s.option) w\(s.window)")
    handle.pointee = 9
    return 0
}
let fakeInvokeTransition: SkyLight.InvokeTransition = { cid, handle, duration in fakeSkyCalls.append("invoke \(cid) \(handle) \(duration)"); return 0 }
let fakeReleaseTransition: SkyLight.ReleaseTransition = { cid, handle in fakeSkyCalls.append("release \(cid) \(handle)"); return 0 }
let fakeGetModelBounds: SkyLight.GetWindowBounds = { cid, window, out in
    fakeSkyCalls.append("model \(cid) \(window)"); out.pointee = fakeModelAnswer; return fakeModelResult
}
nonisolated(unsafe) var fakeNoSpaces = false
let fakeCopySpaces: SkyLight.CopySpacesForWindows = { cid, mask, windows in
    fakeSkyCalls.append("spaces \(cid) \(mask) \(CFArrayGetCount(windows))")
    if fakeNoSpaces { return Unmanaged.passRetained([] as CFArray) }
    switch fakeCopyAnswer {
    case 1: return nil
    case 2: return Unmanaged.passRetained(["x"] as CFArray)
    default: return Unmanaged.passRetained([NSNumber(value: 3), NSNumber(value: 5)] as CFArray)
    }
}
let fakeCopyDisplays: SkyLight.CopyManagedDisplaySpaces = { cid in
    fakeSkyCalls.append("displays \(cid)")
    return fakeCopyAnswer == 1 ? nil : Unmanaged.passRetained([["Display Identifier": "Main", "Spaces": [["id64": 7, "type": 0]]]] as CFArray)
}
// The quick window's bar's: a window's composed transform read, a transform set on Margin's own window.
nonisolated(unsafe) var fakeComposed = CGAffineTransform(a: 1.2, b: 0, c: 0, d: 1.25, tx: -40, ty: -80)
let fakeCatenated: SkyLight.GetCatenatedWindowTransform = { cid, window, out in fakeSkyCalls.append("composed \(cid) \(window)"); out.pointee = fakeComposed; return 0 }
let fakeSetTransform: SkyLight.SetWindowTransform = { cid, window, t in fakeSkyCalls.append("transform \(cid) \(window) \(t.a) \(t.d) \(t.tx) \(t.ty)"); return 0 }
// A window query's: the iterator steps once onto the window (`fakeWindowsLeft`), whose radii are `fakeCorners`.
nonisolated(unsafe) var fakeWindowsLeft = 1
nonisolated(unsafe) var fakeCorners: [Any]? = [16, 16, 11, 11]
nonisolated(unsafe) var fakeQueryNil = false
let fakeQueryWindows: SkyLight.WindowQueryWindows = { cid, windows, count in
    fakeSkyCalls.append("query \(cid) \((windows as NSArray).map { "\($0)" }.joined(separator: ",")) \(count)")
    return fakeQueryNil ? nil : Unmanaged.passRetained("query" as NSString)
}
let fakeQueryResult: SkyLight.WindowQueryResultCopyWindows = { _ in fakeSkyCalls.append("windows"); return Unmanaged.passRetained("iterator" as NSString) }
let fakeIteratorAdvance: SkyLight.WindowIteratorAdvance = { _ in
    fakeSkyCalls.append("advance")
    guard fakeWindowsLeft > 0 else { return false }
    fakeWindowsLeft -= 1
    return true
}
let fakeCornerRadii: SkyLight.WindowIteratorGetCornerRadii = { _ in fakeSkyCalls.append("corners"); return fakeCorners.map { Unmanaged.passRetained($0 as CFArray) } }
// Whether a window is ordered in: `fakeOrderedIn` (nil: the call's error).
nonisolated(unsafe) var fakeOrderedIn: Bool? = true
let fakeIsOrderedIn: SkyLight.WindowIsOrderedIn = { cid, window, out in
    fakeSkyCalls.append("ordered \(cid) \(window)")
    guard let on = fakeOrderedIn else { return 1000 }
    out.pointee = on
    return 0
}

nonisolated(unsafe) var fakeGroup: [Any]?
let fakeAssociatedWindows: SkyLight.CopyAssociatedWindows = { cid, window in
    fakeSkyCalls.append("group \(cid) \(window)")
    guard let fakeGroup else { return nil }
    return Unmanaged.passRetained(fakeGroup as CFArray)
}

// Everything macOS 27.2 has, unless a test takes something away.
final class FakePrivateResolver: PrivateResolver, @unchecked Sendable {
    var version = "27.2"
    var build: String? = "26B123"
    var frameworks = Set(PrivateFramework.allCases)
    var functions = Set(PrivateCalls.functions)

    func open(_ framework: PrivateFramework) -> Bool { frameworks.contains(framework) }
    func function(_ name: String, in framework: PrivateFramework) -> UnsafeRawPointer? {
        guard frameworks.contains(framework), functions.contains(name) else { return nil }
        func p<T>(_ f: T) -> UnsafeRawPointer { unsafeBitCast(f, to: UnsafeRawPointer.self) }
        switch name {
        case "SLSMainConnectionID": return p(fakeMainConnection)
        case "SLSNewTransition": return p(fakeNewTransition)
        case "SLSInvokeTransition": return p(fakeInvokeTransition)
        case "SLSReleaseTransition": return p(fakeReleaseTransition)
        case "SLSGetWindowBounds": return p(fakeGetModelBounds)
        case "SLSCopySpacesForWindows": return p(fakeCopySpaces)
        case "SLSCopyManagedDisplaySpaces": return p(fakeCopyDisplays)
        case "SLSGetCatenatedWindowTransform": return p(fakeCatenated)
        case "SLSSetWindowTransform": return p(fakeSetTransform)
        case "SLSWindowQueryWindows": return p(fakeQueryWindows)
        case "SLSWindowQueryResultCopyWindows": return p(fakeQueryResult)
        case "SLSWindowIteratorAdvance": return p(fakeIteratorAdvance)
        case "SLSWindowIteratorGetCornerRadii": return p(fakeCornerRadii)
        case "SLSWindowIsOrderedIn": return p(fakeIsOrderedIn)
        case "SLSCopyAssociatedWindows": return p(fakeAssociatedWindows)
        default: return nil
        }
    }
}

// A shell's other parts, for the check only: no windows, no apps.
final class StubApps: AppWatch {
    var frontPid: pid_t? { nil }
    func pids(of bundleId: String) -> Set<pid_t> { [] }
    var onChange: ((String) -> Void)?
    func start() {}
    func stop() {}
}

// Everything hosting needs, LaunchServices' and the front app's by name only (never called).
final class FakeWholeResolver: PrivateResolver, @unchecked Sendable {
    let sky = FakePrivateResolver(), rest = HostFakeResolver()
    var gone: Set<String> = []
    var version: String { sky.version }
    var build: String? { sky.build }
    func open(_ framework: PrivateFramework) -> Bool { !gone.contains(framework.rawValue) }
    func function(_ name: String, in framework: PrivateFramework) -> UnsafeRawPointer? {
        guard open(framework), !gone.contains(name) else { return nil }
        return sky.function(name, in: framework) ?? (name == "SLSProcessAssignToSpace" ? UnsafeRawPointer(bitPattern: 0x2000) : rest.function(name, in: framework))
    }
}

// Each part of hosting without its private functions (PublicOnly.swift `StandIns`): the public ones, that part's alone.
func standInsTests() {
    func run(_ gone: Set<String> = [], number: Bool = true, shown: [Int] = [1, 2, 3]) -> (StandIns, FakeWholeResolver, PrivateCalls.Availability, HostCalls.Availability) {
        let real = FakeWholeResolver()
        real.gone = gone
        let s = StandIns(real, number: number, refusing: false, shown: { shown }), a = PrivateCalls.evaluate(s)
        return (s, real, a, HostCalls.evaluate(s, base: a))
    }
    // (Whose each function is: the system's own, a stand-in, nobody's.)
    func whose(_ s: StandIns, _ real: FakeWholeResolver, _ name: String, _ f: PrivateFramework = .skyLight) -> String {
        guard let p = s.function(name, in: f) else { return "none" }
        return p == real.function(name, in: f) ? "real" : "public"
    }
    let polish = ["SLSNewTransition", "SLSGetCatenatedWindowTransform", "SLSWindowQueryWindows", "SLSCopyAssociatedWindows"]
    fakeCopyAnswer = 0; fakeModelResult = 0; fakeModelAnswer = CGRect(x: 10, y: 20, width: 900, height: 700); fakeConnection = 42
    do {
        let (s, real, a, h) = run()
        let all = PrivateCalls.functions + ["SLSProcessAssignToSpace", "SLSSpaceGetType"]
        check("stand-ins: nothing gone: every function the system's own, no line", s.lost.isEmpty && s.line == nil && all.allSatisfy { whose(s, real, $0) == "real" }
              && (HostCalls.launchFunctions + HostCalls.launchKeys + HostCalls.noteFunctions).allSatisfy { whose(s, real, $0, .launchServices) == "real" }
              && a == PrivateCalls.evaluate(real) && h.host && h.functionsFound == 11 && s.version == "27.2" && s.build == "26B123", "\(s.lost) \(a) \(h)")
    }
    for name in ["SLSCopySpacesForWindows", "SLSCopyManagedDisplaySpaces"] {
        let (s, real, a, h) = run([name])
        check("stand-ins: no \(name): the Spaces' reads all public, hosting on, the rest the system's own",
              s.lost == [.spaces: "\(name) missing"] && a.spaces && a.geometry && a.freeze && a.follow && a.corners && a.associations && a.order && h.host && h.opens && h.panesActive
              && ["SLSCopySpacesForWindows", "SLSCopyManagedDisplaySpaces", "SLSWindowIsOrderedIn"].allSatisfy { whose(s, real, $0) == "public" }
              && (polish + ["SLSMainConnectionID", "SLSGetWindowBounds"]).allSatisfy { whose(s, real, $0) == "real" }, "\(s.lost) \(a) \(h)")
        check("stand-ins: no \(name): nothing of the system's asked about the made-up Space", ["SLSProcessAssignToSpace", "SLSSpaceGetType"].allSatisfy { whose(s, real, $0) == "none" })
        check("stand-ins: no \(name): said in the log", s.line == "private calls: public ones in their place: spaces (\(name) missing)", s.line ?? "none")
    }
    do {
        let (s, real, a, h) = run(["SLSGetWindowBounds"])
        check("stand-ins: no SLSGetWindowBounds: a window's place public, everything else the system's own",
              s.lost == [.bounds: "SLSGetWindowBounds missing"] && a.missing.isEmpty && a.geometry && a.spaces && h.host && whose(s, real, "SLSGetWindowBounds") == "public"
              && (polish + ["SLSMainConnectionID", "SLSCopySpacesForWindows", "SLSCopyManagedDisplaySpaces", "SLSWindowIsOrderedIn", "SLSProcessAssignToSpace", "SLSSpaceGetType"]).allSatisfy { whose(s, real, $0) == "real" }, "\(s.lost) \(a)")
    }
    do {
        let (s, real, a, h) = run(["SLSSpaceGetType"])
        check("stand-ins: no SLSSpaceGetType: nothing to stand in for, hosting on", s.lost.isEmpty && a.spaces && h.host && h.missing == ["SLSSpaceGetType"] && whose(s, real, "SLSCopyManagedDisplaySpaces") == "real", "\(s.lost) \(h)")
    }
    // Without the connection nothing of SkyLight's that wants one is ever called with a made-up one.
    for gone in [true, false] {
        fakeConnection = gone ? 42 : 0
        let (s, real, a, h) = run(gone ? ["SLSMainConnectionID"] : [])
        check("stand-ins: the connection \(gone ? "missing" : "answers nothing"): Spaces and places public, the polish off, hosting on",
              Set(s.lost.keys) == [.spaces, .bounds] && s.lost[.spaces] == "SLSMainConnectionID \(gone ? "missing" : "answers nothing")" && a.spaces && a.geometry && a.order && h.host && h.opens && h.panesActive
              && !a.freeze && !a.follow && !a.corners && !a.associations && (polish + ["SLSProcessAssignToSpace", "SLSSpaceGetType"]).allSatisfy { whose(s, real, $0) == "none" }
              && whose(s, real, "SLPSGetFrontProcess") == "real" && whose(s, real, "SLSMainConnectionID") == "public", "\(s.lost) \(a) \(h)")
    }
    fakeConnection = 42
    for name in HostCalls.launchFunctions + HostCalls.launchKeys {
        let (s, real, a, h) = run([name])
        check("stand-ins: no \(name): the start and its options' names public together, everything else the system's own",
              s.lost == [.open: "\(name) missing"] && a.missing.isEmpty && h.host && h.opens && h.missing.isEmpty
              && (HostCalls.launchFunctions + HostCalls.launchKeys).allSatisfy { whose(s, real, $0, .launchServices) == "public" }
              && HostCalls.noteFunctions.allSatisfy { whose(s, real, $0, .launchServices) == "real" }, "\(s.lost) \(h)")
    }
    do {
        let (s, _, a, h) = run(number: false)
        check("stand-ins: no _AXUIElementGetWindow: only that", s.lost == [.number: "_AXUIElementGetWindow missing"] && a.missing.isEmpty && h.missing.isEmpty && h.host, "\(s.lost)")
    }
    do {
        let (s, _, a, h) = run(Set(PrivateFramework.allCases.map(\.rawValue)), number: false)
        check("stand-ins: no private function at all: hosting on, the polish off", Set(s.lost.keys) == Set(HostPart.allCases) && a.spaces && a.geometry && a.order && h.host
              && !a.freeze && !a.follow && !a.corners && !a.associations && !h.opens && !h.panesActive, "\(s.lost) \(a) \(h)")
    }
    // There, and answering nothing.
    fakeCopyAnswer = 1
    check("stand-ins: a list of Spaces that doesn't come: public", run().0.lost == [.spaces: "SLSCopyManagedDisplaySpaces answers nothing"], "\(run().0.lost)")
    fakeCopyAnswer = 0
    fakeNoSpaces = true
    check("stand-ins: no window on the screen in any Space: public", run().0.lost == [.spaces: "SLSCopySpacesForWindows answers nothing"], "\(run().0.lost)")
    check("stand-ins: ...too few on the screen to tell: the system's own", run(shown: [1, 2]).0.lost.isEmpty && run(shown: []).0.lost.isEmpty)
    fakeNoSpaces = false
    fakeModelResult = 1
    check("stand-ins: no window's place told: public", run().0.lost == [.bounds: "SLSGetWindowBounds answers nothing"], "\(run().0.lost)")
    check("stand-ins: ...too few on the screen to tell: the system's own", run(shown: [1, 2]).0.lost.isEmpty)
    fakeModelResult = 0
    // The made-up Space, read as the engine reads it.
    do {
        let (s, _, a, _) = run(["SLSCopyManagedDisplaySpaces"])
        let read = SkyLightSpaces(sky: SkyLight(resolver: s, availability: a, refusing: false), availability: a, refusing: false)
        check("stand-ins: one display with one Space, a Desktop, the one shown", read.displays().map { $0.count == 1 && $0[0].spaces == [ManagedSpace(id: 1, type: ManagedSpace.desktopType)] && $0[0].current == 1 } == true, "\(String(describing: read.displays()))")
        check("stand-ins: a window that isn't is in no Space", read.spaces(of: Int(UInt32.max)) == [])
    }
    check("stand-ins: none in a test by themselves", PublicOnly.lost.isEmpty && PublicOnly.without.isEmpty && !PublicOnly.on && StandIns(RealPrivateResolver()).lost.count >= 3)
}

func privateCallsTests() {
    standInsTests()
    check("private calls: run.sh sets MARGIN_APP_TESTS", PrivateCalls.inTests)

    // ---- the launch check ----
    let all = PrivateCalls.evaluate(FakePrivateResolver())
    check("private calls: all there: freeze and spaces on, nothing missing",
          all.freeze && all.spaces && all.missing.isEmpty && all.reasons.isEmpty, "\(all)")
    check("private calls: the counts (15 functions)", all.functionsFound == 15 && all.functionsTotal == 15, "\(all)")
    check("private calls: nothing checked that nothing calls (the live cover's, the active Space, the bridge's remove, the enumerator's candidate, the route before macOS 27's private Spaces)",
          Set(PrivateCalls.functions).isDisjoint(with: ["SLSGetActiveSpace", "SLSSpaceSetAbsoluteLevel", "SLSSpaceGetAbsoluteLevel", "SLSShowSpaces", "SLSHideSpaces",
                                                         "SLSSpaceAddWindowsAndRemoveFromSpaces", "SLSSetWindowAlpha", "SLSCopyWindowsWithOptionsAndTags",
                                                         "SLSSpaceCreate", "SLSSpaceDestroy"]))

    func without(function name: String) -> PrivateCalls.Availability {
        let r = FakePrivateResolver()
        r.functions.remove(name)
        return PrivateCalls.evaluate(r)
    }
    let a0 = without(function: "SLSMainConnectionID")
    check("private calls: no SLSMainConnectionID: everything off", !a0.freeze && !a0.spaces && !a0.associations && a0.missing == ["SLSMainConnectionID"], "\(a0)")
    for name in ["SLSNewTransition", "SLSInvokeTransition", "SLSReleaseTransition"] {
        let a = without(function: name)
        check("private calls: no \(name): the freeze off, the reads on", !a.freeze && a.spaces && a.missing == [name] && a.reasons["freeze"] == "\(name) missing", "\(a)")
    }
    for name in ["SLSCopySpacesForWindows", "SLSCopyManagedDisplaySpaces"] {
        let a = without(function: name)
        check("private calls: no \(name): the reads off, the freeze on", a.freeze && !a.spaces && a.missing == [name] && a.reasons["spaces"] == "\(name) missing", "\(a)")
    }
    do {
        let r = FakePrivateResolver()
        r.frameworks.remove(.skyLight)
        let a = PrivateCalls.evaluate(r)
        check("private calls: SkyLight doesn't open: everything off, only the framework named", !a.freeze && !a.spaces && a.missing == ["SkyLight.framework"] && a.functionsFound == 0, "\(a)")
    }
    do {
        let r = FakePrivateResolver()
        r.functions.subtract(["SLSNewTransition", "SLSInvokeTransition", "SLSReleaseTransition", "SLSWindowIsOrderedIn"])
        let a = PrivateCalls.evaluate(r)
        check("private calls: several at once: each named once, each part off with its own reasons",
              !a.freeze && a.spaces && !a.order && Set(a.missing) == ["SLSNewTransition", "SLSInvokeTransition", "SLSReleaseTransition", "SLSWindowIsOrderedIn"]
              && (a.reasons["freeze"] ?? "").hasSuffix("and 1 more") && a.reasons["order"] == "SLSWindowIsOrderedIn missing", "\(a)")
    }

    // ---- the macOS build, in a test's own defaults ----
    let suite = "margin-private-calls-tests-\(UUID().uuidString)"
    if let defaults = UserDefaults(suiteName: suite) {
        defer { defaults.removePersistentDomain(forName: suite) }
        check("private calls: the first build checked", PrivateCalls.noteBuild("26B123", defaults: defaults) == "private calls: first check on macOS build 26B123" && defaults.string(forKey: PrivateCalls.buildKey) == "26B123")
        check("private calls: the same build: no line", PrivateCalls.noteBuild("26B123", defaults: defaults) == nil)
        check("private calls: a new build: one line, kept", PrivateCalls.noteBuild("26C45", defaults: defaults) == "private calls: macOS build changed from 26B123 to 26C45: private calls checked again" && defaults.string(forKey: PrivateCalls.buildKey) == "26C45")
        check("private calls: no build read: said, nothing kept", PrivateCalls.noteBuild(nil, defaults: defaults) != nil && defaults.string(forKey: PrivateCalls.buildKey) == "26C45")

        // The check: the build's line, then one launch line, ids and counts only.
        var said: [String] = []
        let echo = Diagnostics.echo
        Diagnostics.echo = { said.append($0) }
        let r = FakePrivateResolver()
        r.functions.remove("SLSNewTransition")
        let a = PrivateCalls.check(resolver: r, defaults: defaults)
        Diagnostics.echo = echo
        check("private calls: check: the freeze off for the missing call", !a.freeze && a.spaces)
        check("private calls: check: the build's line, then the launch line", said.count == 2 && said[0].contains("changed from 26C45 to 26B123"), "\(said)")
        let line = said.last ?? ""
        check("private calls: the launch line",
              line.hasPrefix("private calls on macOS 27.2 (26B123): freeze off: SLSNewTransition missing, spaces ok, geometry ok (14/15 functions); follow ok, corners ok, order ok, associations ok in "), line)
        said = []
        Diagnostics.echo = { said.append($0) }
        _ = PrivateCalls.check(resolver: FakePrivateResolver(), defaults: nil)
        Diagnostics.echo = echo
        check("private calls: check with no defaults: the launch line only, all ok", said.count == 1 && said[0].contains("freeze ok, spaces ok, geometry ok (15/15 functions); follow ok, corners ok, order ok, associations ok in "), "\(said)")
    } else { check("private calls: a test's defaults", false) }

    do {
        let a = without(function: "SLSGetWindowBounds")
        check("private calls: missing model geometry disables only native preview geometry", !a.geometry && a.freeze && a.spaces && a.reasons["geometry"] == "SLSGetWindowBounds missing")
    }
    // ---- the quick window's bar following its window (QuickBar.swift) ----
    check("follow: all there: on, with no reason", all.follow && all.reasons["follow"] == nil, "\(all)")
    for name in ["SLSGetCatenatedWindowTransform", "SLSSetWindowTransform"] {
        let a = without(function: name)
        check("follow: no \(name): the bar's following off (it hides through a spring), everything else on",
              !a.follow && a.freeze && a.spaces && a.geometry && a.missing == [name] && a.reasons["follow"] == "\(name) missing", "\(a)")
        let sky = SkyLight(resolver: FakePrivateResolver(), availability: a, refusing: false)
        check("follow: no \(name): the wrappers say nothing and set nothing", !sky.canFollow && sky.composedTransform(of: 7) == nil && !sky.setTransform(.identity, ofOwn: 8))
    }
    do {
        fakeSkyCalls = []
        let sky = SkyLight(resolver: FakePrivateResolver(), availability: all, refusing: false)
        let t = sky.composedTransform(of: 7)
        let set = sky.setTransform(CGAffineTransform(a: 2, b: 0, c: 0, d: 4, tx: -10, ty: -20), ofOwn: 8)
        check("follow: another window's composed transform read, a transform set on Margin's own",
              sky.canFollow && t == fakeComposed && set && fakeSkyCalls == ["cid", "composed 42 7", "cid", "transform 42 8 2.0 4.0 -10.0 -20.0"], "\(fakeSkyCalls)")
        check("follow: a degenerate transform is never set", !sky.setTransform(CGAffineTransform(a: 0, b: 0, c: 0, d: 1, tx: 0, ty: 0), ofOwn: 8))
        let refusing = SkyLight(resolver: FakePrivateResolver(), availability: all)
        check("follow: under the tests the wrappers refuse", refusing.composedTransform(of: 7) == nil && !refusing.setTransform(.identity, ofOwn: 8))
    }
    // ---- a strip's window group ----
    do {
        let a = without(function: "SLSCopyAssociatedWindows")
        let missing = SkyLight(resolver: FakePrivateResolver(), availability: a, refusing: false)
        let refusing = SkyLight(resolver: FakePrivateResolver(), availability: all)
        let sky = SkyLight(resolver: FakePrivateResolver(), availability: all, refusing: false)
        fakeSkyCalls = []
        fakeGroup = [8, 7, 6]
        check("groups: only this check turns off if the call is missing",
              all.associations && !a.associations && a.spaces && a.order && a.geometry && a.corners
              && a.reasons["associations"] == "SLSCopyAssociatedWindows missing" && missing.associatedWindows(7) == nil)
        check("groups: the test guard and invalid IDs never reach the system",
              refusing.associatedWindows(7) == nil && sky.associatedWindows(0) == nil && sky.associatedWindows(-1) == nil
              && sky.associatedWindows(Int.max) == nil && fakeSkyCalls.isEmpty, "\(fakeSkyCalls)")
        check("groups: read the queried strip and the other window IDs",
              sky.associatedWindows(7) == [8, 7, 6] && fakeSkyCalls == ["cid", "group 42 7"], "\(fakeSkyCalls)")
        fakeGroup = [7]
        check("groups: an unrelated strip is its own group", sky.associatedWindows(7) == [7])
        let bad: [[Any]?] = [nil, [], [9], [7, 0], [7, -1], [7, 1.25], [7, true], [7, Int.max], [7, "x"]]
        for (index, value) in bad.enumerated() {
            fakeGroup = value
            check("groups: a failed or malformed read is unknown (\(index))", sky.associatedWindows(7) == nil)
        }
        fakeGroup = nil
    }
    // ---- whether a window is ordered in (HostSystem `orderedIn`: a closed window its app keeps listed) ----
    check("order: all there: on, with no reason", all.order && all.reasons["order"] == nil, "\(all)")
    do {
        let a = without(function: "SLSWindowIsOrderedIn")
        check("order: no SLSWindowIsOrderedIn: the order's part off, everything else on",
              !a.order && a.freeze && a.spaces && a.geometry && a.follow && a.corners && a.missing == ["SLSWindowIsOrderedIn"] && a.reasons["order"] == "SLSWindowIsOrderedIn missing", "\(a)")
        let sky = SkyLight(resolver: FakePrivateResolver(), availability: a, refusing: false)
        fakeSkyCalls = []
        check("order: no SLSWindowIsOrderedIn: unknown, nothing called", sky.orderedIn(7) == nil && !fakeSkyCalls.contains { $0.hasPrefix("ordered") }, "\(fakeSkyCalls)")
    }
    do {
        let sky = SkyLight(resolver: FakePrivateResolver(), availability: all, refusing: false)
        fakeSkyCalls = []
        fakeOrderedIn = false
        check("order: an ordered-out window read as out, on the main connection", sky.orderedIn(7) == false && fakeSkyCalls == ["cid", "ordered 42 7"], "\(fakeSkyCalls)")
        fakeOrderedIn = true
        check("order: an ordered-in window read as in", sky.orderedIn(7) == true)
        fakeOrderedIn = nil
        check("order: the call's error: unknown", sky.orderedIn(7) == nil)
        fakeOrderedIn = true
        check("order: no window number: unknown, nothing called", sky.orderedIn(0) == nil && sky.orderedIn(-3) == nil)
    }
    // ---- a window's own corners (MarginWindowController `hostedCorners`) ----
    check("corners: all there: on, with no reason", all.corners && all.reasons["corners"] == nil, "\(all)")
    for name in ["SLSWindowQueryWindows", "SLSWindowQueryResultCopyWindows", "SLSWindowIteratorAdvance", "SLSWindowIteratorGetCornerRadii"] {
        let a = without(function: name)
        check("corners: no \(name): the corners' part off (square holes), everything else on",
              !a.corners && a.freeze && a.spaces && a.geometry && a.follow && a.missing == [name] && a.reasons["corners"] == "\(name) missing", "\(a)")
        let sky = SkyLight(resolver: FakePrivateResolver(), availability: a, refusing: false)
        fakeSkyCalls = []
        check("corners: no \(name): nothing read, nothing called", sky.cornerRadii(of: 7) == nil && !fakeSkyCalls.contains { $0.hasPrefix("query") }, "\(fakeSkyCalls)")
    }
    do {
        let sky = SkyLight(resolver: FakePrivateResolver(), availability: all, refusing: false)
        fakeSkyCalls = []
        fakeWindowsLeft = 1
        fakeCorners = [16, 16, 11, 11]
        check("corners: the window's four, clockwise from its top left, from one query of it",
              sky.cornerRadii(of: 7) == [16, 16, 11, 11] && fakeSkyCalls == ["cid", "query 42 7 1", "windows", "advance", "corners"], "\(fakeSkyCalls)")
        fakeWindowsLeft = 0
        check("corners: the query found no window: unknown", sky.cornerRadii(of: 7) == nil)
        fakeWindowsLeft = 1
        fakeQueryNil = true
        check("corners: no query: unknown", sky.cornerRadii(of: 7) == nil)
        fakeQueryNil = false
        fakeWindowsLeft = 1
        fakeCorners = [0.01, 0.01, 0.01, 0.01]
        check("corners: an app told to draw them square: none", sky.cornerRadii(of: 7) == [0, 0, 0, 0])
        for bad: [Any]? in [[Double.nan, 0, 0, 0], [-1, 0, 0, 0], [16, Double.infinity, 16, 16], [500, 0, 0, 0], [16, 16], [], ["a", "b", "c", "d"], nil] {
            fakeWindowsLeft = 1
            fakeCorners = bad
            check("corners: \(String(describing: bad)) isn't four radii: unknown", sky.cornerRadii(of: 7) == nil)
        }
        fakeSkyCalls = []
        check("corners: invalid IDs are never queried", sky.cornerRadii(of: 0) == nil && sky.cornerRadii(of: -3) == nil && fakeSkyCalls.isEmpty, "\(fakeSkyCalls)")
        let refusing = SkyLight(resolver: FakePrivateResolver(), availability: all)
        fakeSkyCalls = []
        check("corners: under the tests the wrapper refuses", refusing.cornerRadii(of: 7) == nil && fakeSkyCalls.isEmpty)
        fakeCorners = [16, 16, 11, 11]
        fakeWindowsLeft = 1
    }
    // ---- the wrappers ----
    do {
        fakeSkyCalls = []
        let sky = SkyLight(resolver: FakePrivateResolver(), availability: all)
        check("private calls: the wrappers refuse under MARGIN_APP_TESTS", sky.refuses)
        let refused = sky.freeze() == nil && sky.reveal(9) == nil && sky.release(9) == nil
            && sky.modelBounds(of: 3) == nil && sky.spaces(forWindows: [3]) == nil && sky.managedDisplaySpaces() == nil
        check("private calls: refused: every wrapper answers nothing, and no function is called", refused && fakeSkyCalls.isEmpty, "\(fakeSkyCalls)")
    }
    do {
        // Not refusing, against this file's fakes only: what each wrapper sends and reads.
        fakeSkyCalls = []
        fakeCopyAnswer = 0
        let sky = SkyLight(resolver: FakePrivateResolver(), availability: all, refusing: false)
        fakeModelResult = 0
        fakeModelAnswer = CGRect(x: 10, y: 20, width: 900, height: 700)
        check("model geometry: reads the requested window on the owned connection", sky.modelBounds(of: 12) == fakeModelAnswer && fakeSkyCalls == ["cid", "model 42 12"], "\(fakeSkyCalls)")
        fakeModelResult = 1
        check("model geometry: an API error is unknown", sky.modelBounds(of: 12) == nil)
        fakeModelResult = 0
        fakeModelAnswer.size.width = .nan
        check("model geometry: invalid dimensions are unknown", sky.modelBounds(of: 12) == nil)
        check("model geometry: invalid IDs are never queried", sky.modelBounds(of: -1) == nil)
        fakeSkyCalls = []
        let frozen = sky.freeze()
        check("private calls: freeze: spec version 0, type 1; the handle", frozen?.result == 0 && frozen?.handle == 9 && fakeSkyCalls == ["cid", "new 42 v0 t1 o0 w0"], "\(fakeSkyCalls)")
        fakeSkyCalls = []
        check("private calls: reveal with no animation, release", sky.reveal(9) == 0 && sky.release(9) == 0 && fakeSkyCalls == ["cid", "invoke 42 9 0.0", "cid", "release 42 9"], "\(fakeSkyCalls)")
        check("private calls: a window's Spaces, mask 7", sky.spaces(forWindows: [3, 4]) == [3, 5] && fakeSkyCalls.last == "spaces 42 7 2", "\(fakeSkyCalls)")
        check("private calls: the displays' Spaces", sky.managedDisplaySpaces()?.first?["Display Identifier"] as? String == "Main")
        fakeCopyAnswer = 1
        check("private calls: a nil Copy result reads as unknown", sky.spaces(forWindows: [3]) == nil && sky.managedDisplaySpaces() == nil)
        fakeCopyAnswer = 2
        check("private calls: a Copy result that isn't numbers reads as unknown", sky.spaces(forWindows: [3]) == nil)
        fakeCopyAnswer = 0
    }
    do {
        // Only what the check passed is filled in.
        let none = SkyLight(resolver: FakePrivateResolver(), availability: .off, refusing: false)
        fakeSkyCalls = []
        check("private calls: nothing passed: nothing called", none.freeze() == nil && none.spaces(forWindows: [3]) == nil && fakeSkyCalls.isEmpty, "\(fakeSkyCalls)")
    }

    // ---- the real resolver, made here only to see it refuse ----
    do {
        let real = RealPrivateResolver()
        let a = PrivateCalls.evaluate(real)
        check("private calls: the real resolver under MARGIN_APP_TESTS opens and finds nothing",
              !real.open(.skyLight) && real.function("SLSMainConnectionID", in: .skyLight) == nil
              && !a.freeze && !a.spaces && a.missing == ["SkyLight.framework"], "\(a)")
        check("private calls: the build reads (kern.osversion)", (real.build ?? "").isEmpty == false && real.version.contains("."))
    }

    // ---- the shell ----
    do {
        let shell = Shell(link: SocketLink(), apps: StubApps(), hotKeys: FakeRegistrar(), options: { var o = Shell.Options(); o.harness = true; return o }())
        shell.checkPrivateCalls()
        check("private calls: a shell with no resolver checks nothing: all off", shell.privateCalls == .off && shell.skyLight == nil)
        var options = Shell.Options()
        options.harness = true
        options.privateResolver = FakePrivateResolver()
        let faked = Shell(link: SocketLink(), apps: StubApps(), hotKeys: FakeRegistrar(), options: options)
        let echo = Diagnostics.echo
        Diagnostics.echo = { _ in }
        faked.checkPrivateCalls()
        Diagnostics.echo = echo
        check("private calls: a shell with a fake resolver: its availability, its wrappers refusing", faked.privateCalls.spaces && faked.skyLight?.refuses == true)
    }
}
