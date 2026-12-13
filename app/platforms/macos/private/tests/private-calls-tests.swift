// macOS's private calls (PrivateCalls.swift), part of tests.swift's run, against
// a fake resolver whose "functions" are this file's own (no real private
// function is ever called here, and nothing freezes the screen): the launch
// check's availability for each missing framework, function, class and
// selector and each changed type encoding,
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

let fakeMainConnection: SkyLight.MainConnectionID = { fakeSkyCalls.append("cid"); return 42 }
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
let fakeCopySpaces: SkyLight.CopySpacesForWindows = { cid, mask, windows in
    fakeSkyCalls.append("spaces \(cid) \(mask) \(CFArrayGetCount(windows))")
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
let fakeSpaceCreate: SkyLight.SpaceCreate = { cid, kind, _ in fakeSkyCalls.append("create \(cid) \(kind)"); return 2431 }
let fakeSpaceDestroy: SkyLight.SpaceDestroy = { cid, space in fakeSkyCalls.append("destroy \(cid) \(space)") }
// The slot's: the last reservation set is what the values read back (0 the set one, 1 nil, 2 no layout manager, 3 an edge not a number).
nonisolated(unsafe) var fakeReserved: [String: Any] = ["Left": 0, "Right": 0, "Top": 0, "Bottom": 0]
nonisolated(unsafe) var fakeValuesAnswer: Int = 0
let fakeReserveEdges: SkyLight.SpaceSetEdgeReservation = { cid, space, mask, left, right, top, bottom in
    fakeSkyCalls.append("reserve \(cid) \(space) m\(mask) \(left) \(right) \(top) \(bottom)")
    fakeReserved = ["Left": left, "Right": right, "Top": top, "Bottom": bottom]
}
let fakeSpaceValues: SkyLight.SpaceCopyValues = { cid, space in
    fakeSkyCalls.append("values \(cid) \(space)")
    switch fakeValuesAnswer {
    case 1: return nil
    case 2: return Unmanaged.passRetained(["type": 0] as CFDictionary)
    case 3: return Unmanaged.passRetained(["TileLayoutManager": ["ReservedArea": ["Left": "x", "Right": 0, "Top": 0, "Bottom": 0]]] as CFDictionary)
    default: return Unmanaged.passRetained(["type": 4, "TileLayoutManager": ["ReservedArea": fakeReserved, "Layout Rect": ["X": 0, "Y": 0, "Width": 1512, "Height": 982]]] as CFDictionary)
    }
}
// The bridge's: init consumes the object alloc made (released here) and returns its own, +1.
let fakeInitAddRemove: SkyLight.InitAddRemove = { raw, _, space, windows, options in
    Unmanaged<AnyObject>.fromOpaque(raw).release()
    fakeSkyCalls.append("init add \(space) \(windows.count) \(options)")
    return Unmanaged.passRetained(NSObject())
}
let fakePerform: SkyLight.Perform = { _, sel in fakeSkyCalls.append("perform \(NSStringFromSelector(sel))") }
// The quick window's bar's: a window's composed transform read, a transform set on Margin's own window.
nonisolated(unsafe) var fakeComposed = CGAffineTransform(a: 1.2, b: 0, c: 0, d: 1.25, tx: -40, ty: -80)
let fakeCatenated: SkyLight.GetCatenatedWindowTransform = { cid, window, out in fakeSkyCalls.append("composed \(cid) \(window)"); out.pointee = fakeComposed; return 0 }
let fakeSetTransform: SkyLight.SetWindowTransform = { cid, window, t in fakeSkyCalls.append("transform \(cid) \(window) \(t.a) \(t.d) \(t.tx) \(t.ty)"); return 0 }
// A window query's: the iterator steps once onto the window (`fakeWindowsLeft`), whose radii are `fakeCorners`.
nonisolated(unsafe) var fakeWindowsLeft = 1
nonisolated(unsafe) var fakeCorners = CGSize(width: 16, height: 11)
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
let fakeCornerRadii: SkyLight.WindowIteratorGetCornerRadii = { _ in fakeSkyCalls.append("corners"); return fakeCorners }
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
    var classes = Set(PrivateCalls.classes)
    var selectors = Set(PrivateCalls.selectors.map(\.label))
    var encodings = Dictionary(uniqueKeysWithValues: PrivateCalls.selectors.map { ($0.label, $0.encoding) })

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
        case "SLSSpaceCreate": return p(fakeSpaceCreate)
        case "SLSSpaceDestroy": return p(fakeSpaceDestroy)
        case "SLSSpaceSetEdgeReservation": return p(fakeReserveEdges)
        case "SLSSpaceCopyValues": return p(fakeSpaceValues)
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
    // A stand-in class, so alloc is NSObject's own.
    func objcClass(_ name: String) -> AnyClass? { classes.contains(name) ? NSObject.self : nil }
    func responds(_ className: String, _ selector: String) -> Bool { classes.contains(className) && selectors.contains("\(className) -\(selector)") }
    func typeEncoding(_ className: String, _ selector: String) -> String? { encodings["\(className) -\(selector)"] }
    func implementation(_ className: String, _ selector: String) -> UnsafeRawPointer? {
        guard responds(className, selector) else { return nil }
        func p<T>(_ f: T) -> UnsafeRawPointer { unsafeBitCast(f, to: UnsafeRawPointer.self) }
        return selector == PrivateCalls.initAddRemove ? p(fakeInitAddRemove) : p(fakePerform)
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

func privateCallsTests() {
    check("private calls: run.sh sets MARGIN_APP_TESTS", PrivateCalls.inTests)

    // ---- the launch check ----
    let all = PrivateCalls.evaluate(FakePrivateResolver())
    check("private calls: all there: freeze, spaces and park on, nothing missing or changed",
          all.freeze && all.spaces && all.park && all.missing.isEmpty && all.mismatched.isEmpty && all.reasons.isEmpty, "\(all)")
    check("private calls: the counts (19 functions, 1 class, 2 selectors)",
          all.functionsFound == 19 && all.functionsTotal == 19 && all.classesFound == 1 && all.classesTotal == 1 && all.selectorsFound == 2 && all.selectorsTotal == 2, "\(all)")
    check("private calls: nothing checked that nothing calls (the live cover's, the active Space, the bridge's remove, the enumerator's candidate)",
          Set(PrivateCalls.functions).isDisjoint(with: ["SLSGetActiveSpace", "SLSSpaceSetAbsoluteLevel", "SLSSpaceGetAbsoluteLevel", "SLSShowSpaces", "SLSHideSpaces",
                                                         "SLSSpaceAddWindowsAndRemoveFromSpaces", "SLSSetWindowAlpha", "SLSCopyWindowsWithOptionsAndTags"])
          && PrivateCalls.classes == [PrivateCalls.addRemoveClass])

    func without(function name: String) -> PrivateCalls.Availability {
        let r = FakePrivateResolver()
        r.functions.remove(name)
        return PrivateCalls.evaluate(r)
    }
    let a0 = without(function: "SLSMainConnectionID")
    check("private calls: no SLSMainConnectionID: everything off", !a0.freeze && !a0.spaces && !a0.park && !a0.associations && a0.missing == ["SLSMainConnectionID"], "\(a0)")
    for name in ["SLSNewTransition", "SLSInvokeTransition", "SLSReleaseTransition"] {
        let a = without(function: name)
        check("private calls: no \(name): the freeze off, the reads and parking on", !a.freeze && a.spaces && a.park && a.missing == [name] && a.reasons["freeze"] == "\(name) missing", "\(a)")
    }
    for name in ["SLSCopySpacesForWindows", "SLSCopyManagedDisplaySpaces"] {
        let a = without(function: name)
        check("private calls: no \(name): the reads and parking off, the freeze on", a.freeze && !a.spaces && !a.park && a.missing == [name] && a.reasons["park"] == "the Space reads are off", "\(a)")
    }
    for name in ["SLSSpaceCreate", "SLSSpaceDestroy"] {
        let a = without(function: name)
        check("private calls: no \(name): parking off", a.freeze && a.spaces && !a.park && a.missing == [name] && a.functionsFound == 18, "\(a)")
    }
    for name in PrivateCalls.classes {
        let r = FakePrivateResolver()
        r.classes.remove(name)
        let a = PrivateCalls.evaluate(r)
        check("private calls: no class \(name): parking off, its selectors not counted", a.freeze && a.spaces && !a.park && a.missing == [name] && a.classesFound == 0 && a.selectorsFound == 0 && a.mismatched.isEmpty, "\(a)")
    }
    for s in PrivateCalls.selectors {
        let r = FakePrivateResolver()
        r.selectors.remove(s.label)
        let a = PrivateCalls.evaluate(r)
        check("private calls: \(s.label) not answered: parking off", a.freeze && a.spaces && !a.park && a.missing == [s.label] && a.selectorsFound == 1, "\(a)")
    }
    for s in PrivateCalls.selectors {
        let r = FakePrivateResolver()
        r.encodings[s.label] = "@40@0:8Q16@24I32I36"
        let a = PrivateCalls.evaluate(r)
        check("private calls: \(s.label)'s encoding changed: parking off, the selector counted as there",
              a.freeze && a.spaces && !a.park && a.missing.isEmpty && a.mismatched == [s.label] && a.selectorsFound == 2 && (a.reasons["park"] ?? "").contains("encoding changed"), "\(a)")
        r.encodings[s.label] = nil
        let b = PrivateCalls.evaluate(r)
        check("private calls: \(s.label) with no encoding at all: parking off, mismatched", !b.park && b.mismatched == [s.label], "\(b)")
    }
    do {
        let r = FakePrivateResolver()
        r.frameworks.remove(.skyLight)
        let a = PrivateCalls.evaluate(r)
        check("private calls: SkyLight doesn't open: everything off, only the framework named", !a.freeze && !a.spaces && !a.park && a.missing == ["SkyLight.framework"] && a.functionsFound == 0, "\(a)")
        let w = FakePrivateResolver()
        w.frameworks.remove(.windowManagement)
        let b = PrivateCalls.evaluate(w)
        check("private calls: WindowManagement doesn't open: parking off only", b.freeze && b.spaces && !b.park && b.missing == ["WindowManagement.framework"], "\(b)")
    }
    do {
        let r = FakePrivateResolver()
        r.functions.subtract(["SLSNewTransition", "SLSSpaceCreate"])
        r.selectors.remove(PrivateCalls.selectors[1].label)
        r.encodings[PrivateCalls.selectors[0].label] = "x"
        let a = PrivateCalls.evaluate(r)
        check("private calls: several at once: each named once, each part off with its own reasons",
              !a.freeze && a.spaces && !a.park && Set(a.missing) == ["SLSNewTransition", "SLSSpaceCreate", PrivateCalls.selectors[1].label] && a.mismatched == [PrivateCalls.selectors[0].label]
              && (a.reasons["park"] ?? "").hasSuffix("and 1 more"), "\(a)")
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
        r.encodings[PrivateCalls.selectors[0].label] = "@40@0:8"
        let a = PrivateCalls.check(resolver: r, defaults: defaults)
        Diagnostics.echo = echo
        check("private calls: check: parking off for the changed encoding", a.freeze && a.spaces && !a.park)
        check("private calls: check: the build's line, then the launch line", said.count == 2 && said[0].contains("changed from 26C45 to 26B123"), "\(said)")
        let line = said.last ?? ""
        check("private calls: the launch line",
              line.hasPrefix("private calls on macOS 27.2 (26B123): freeze ok, spaces ok, park off: -initWithSpaceID:windows:options: encoding changed (@40@0:8, expected @36@0:8Q16@24I32)")
              && line.contains("(19/19 functions, 1/1 classes, 2/2 selectors, 1 encoding changed); slot ok, follow ok, corners ok, order ok, associations ok in "), line)
        said = []
        Diagnostics.echo = { said.append($0) }
        _ = PrivateCalls.check(resolver: FakePrivateResolver(), defaults: nil)
        Diagnostics.echo = echo
        check("private calls: check with no defaults: the launch line only, all ok", said.count == 1 && said[0].contains("freeze ok, spaces ok, park ok, geometry ok (19/19 functions, 1/1 classes, 2/2 selectors, encodings ok); slot ok, follow ok, corners ok, order ok, associations ok in "), "\(said)")
    } else { check("private calls: a test's defaults", false) }

    do {
        let a = without(function: "SLSGetWindowBounds")
        check("private calls: missing model geometry disables only native preview geometry", !a.geometry && a.freeze && a.spaces && a.park && a.reasons["geometry"] == "SLSGetWindowBounds missing")
    }
    // ---- the quick window's bar following its window (QuickBar.swift) ----
    check("follow: all there: on, with no reason", all.follow && all.reasons["follow"] == nil, "\(all)")
    for name in ["SLSGetCatenatedWindowTransform", "SLSSetWindowTransform"] {
        let a = without(function: name)
        check("follow: no \(name): the bar's following off (it hides through a spring), everything else on",
              !a.follow && a.freeze && a.spaces && a.park && a.geometry && a.slot && a.missing == [name] && a.reasons["follow"] == "\(name) missing", "\(a)")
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
              all.associations && !a.associations && a.park && a.order && a.geometry && a.corners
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
              !a.order && a.freeze && a.spaces && a.park && a.geometry && a.slot && a.follow && a.corners && a.missing == ["SLSWindowIsOrderedIn"] && a.reasons["order"] == "SLSWindowIsOrderedIn missing", "\(a)")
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
              !a.corners && a.freeze && a.spaces && a.park && a.geometry && a.slot && a.follow && a.missing == [name] && a.reasons["corners"] == "\(name) missing", "\(a)")
        let sky = SkyLight(resolver: FakePrivateResolver(), availability: a, refusing: false)
        fakeSkyCalls = []
        check("corners: no \(name): nothing read, nothing called", sky.cornerRadii(of: 7) == nil && !fakeSkyCalls.contains { $0.hasPrefix("query") }, "\(fakeSkyCalls)")
    }
    do {
        let sky = SkyLight(resolver: FakePrivateResolver(), availability: all, refusing: false)
        fakeSkyCalls = []
        fakeWindowsLeft = 1
        fakeCorners = CGSize(width: 16, height: 11)
        check("corners: the window's top corners, then its bottom ones, from one query of it",
              sky.cornerRadii(of: 7) == [16, 16, 11, 11] && fakeSkyCalls == ["cid", "query 42 7 1", "windows", "advance", "corners"], "\(fakeSkyCalls)")
        fakeWindowsLeft = 0
        check("corners: the query found no window: unknown", sky.cornerRadii(of: 7) == nil)
        fakeWindowsLeft = 1
        fakeQueryNil = true
        check("corners: no query: unknown", sky.cornerRadii(of: 7) == nil)
        fakeQueryNil = false
        for bad in [CGSize(width: CGFloat.nan, height: 0), CGSize(width: -1, height: 0), CGSize(width: 16, height: CGFloat.infinity), CGSize(width: 500, height: 0)] {
            fakeWindowsLeft = 1
            fakeCorners = bad
            check("corners: \(bad) isn't a radius: unknown", sky.cornerRadii(of: 7) == nil)
        }
        fakeSkyCalls = []
        check("corners: invalid IDs are never queried", sky.cornerRadii(of: 0) == nil && sky.cornerRadii(of: -3) == nil && fakeSkyCalls.isEmpty, "\(fakeSkyCalls)")
        let refusing = SkyLight(resolver: FakePrivateResolver(), availability: all)
        fakeSkyCalls = []
        check("corners: under the tests the wrapper refuses", refusing.cornerRadii(of: 7) == nil && fakeSkyCalls.isEmpty)
        fakeCorners = CGSize(width: 16, height: 11)
        fakeWindowsLeft = 1
    }
    // ---- the slot's part ----
    check("slot: all there: on, with no reason", all.slot && all.reasons["slot"] == nil, "\(all)")
    for name in ["SLSSpaceSetEdgeReservation", "SLSSpaceCopyValues"] {
        let a = without(function: name)
        check("slot: no \(name): the slot off, everything else on", !a.slot && a.freeze && a.spaces && a.park && a.geometry && a.missing == [name] && a.reasons["slot"] == "\(name) missing", "\(a)")
    }
    do {
        let a = without(function: "SLSCopySpacesForWindows")
        check("slot: no Space reads: the slot off (a window's Space is unknown)", !a.slot && a.reasons["slot"] == "the Space reads are off", "\(a)")
        let b = without(function: "SLSGetWindowBounds")
        check("slot: no model geometry: the slot off (nothing to verify with)", !b.slot && b.reasons["slot"] == "model geometry is off", "\(b)")
        let r = FakePrivateResolver()
        r.encodings[PrivateCalls.selectors[0].label] = "x"
        check("slot: parking off for a changed encoding: the slot stays on", PrivateCalls.evaluate(r).slot)
    }
    // ---- the wrappers ----
    do {
        fakeSkyCalls = []
        let sky = SkyLight(resolver: FakePrivateResolver(), availability: all)
        check("private calls: the wrappers refuse under MARGIN_APP_TESTS", sky.refuses)
        let refused = sky.freeze() == nil && sky.reveal(9) == nil && sky.release(9) == nil
            && sky.modelBounds(of: 3) == nil && sky.spaces(forWindows: [3]) == nil && sky.managedDisplaySpaces() == nil && sky.createSpace() == nil
            && !sky.destroySpace(2431) && !sky.bridgeAdd(windows: [3], toSpace: 2431)
            && !sky.reserveEdges(of: 7, left: 248, right: 8, top: 8, bottom: 8) && sky.reservedEdges(of: 7) == nil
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
        fakeSkyCalls = []
        check("private calls: a private Space made and destroyed", sky.createSpace() == 2431 && sky.destroySpace(2431) && fakeSkyCalls == ["cid", "create 42 1", "cid", "destroy 42 2431"], "\(fakeSkyCalls)")
        fakeSkyCalls = []
        check("private calls: the bridge: add with options 7, then perform", sky.bridgeAdd(windows: [3, 4], toSpace: 2431) && fakeSkyCalls == ["init add 2431 2 7", "perform performWithWMBridgeDelegate"], "\(fakeSkyCalls)")
        fakeSkyCalls = []
        fakeSkyCalls = []
        fakeValuesAnswer = 0
        check("slot: all four edges sent as whole points, mask 15", sky.reserveEdges(of: 7, left: 248.4, right: 8, top: 7.6, bottom: 8) && fakeSkyCalls == ["cid", "reserve 42 7 m15 248.0 8.0 8.0 8.0"], "\(fakeSkyCalls)")
        let read = sky.reservedEdges(of: 7)
        check("slot: the reservation read back from the Space's values", read?.left == 248 && read?.right == 8 && read?.top == 8 && read?.bottom == 8 && fakeSkyCalls.last == "values 42 7", "\(fakeSkyCalls)")
        fakeSkyCalls = []
        check("slot: a negative, infinite or missing edge, or no Space, is never sent",
              !sky.reserveEdges(of: 7, left: -1, right: 0, top: 0, bottom: 0) && !sky.reserveEdges(of: 7, left: .infinity, right: 0, top: 0, bottom: 0)
              && !sky.reserveEdges(of: 7, left: .nan, right: 0, top: 0, bottom: 0) && !sky.reserveEdges(of: 0, left: 8, right: 8, top: 8, bottom: 8) && sky.reservedEdges(of: 0) == nil && fakeSkyCalls.isEmpty, "\(fakeSkyCalls)")
        fakeValuesAnswer = 1
        check("slot: nil values read as unknown", sky.reservedEdges(of: 7) == nil)
        fakeValuesAnswer = 2
        check("slot: a Space with no layout manager (a Desktop) reads as unknown", sky.reservedEdges(of: 7) == nil)
        fakeValuesAnswer = 3
        check("slot: an edge that isn't a number reads as unknown", sky.reservedEdges(of: 7) == nil)
        fakeValuesAnswer = 0
        check("slot: zeros give the whole Space back", sky.reserveEdges(of: 7, left: 0, right: 0, top: 0, bottom: 0) && sky.reservedEdges(of: 7)?.left == 0)
    }
    do {
        // Only what the check passed is filled in: a changed encoding never reaches its initializer.
        fakeSkyCalls = []
        let r = FakePrivateResolver()
        r.encodings[PrivateCalls.selectors[0].label] = "x"
        let a = PrivateCalls.evaluate(r)
        let sky = SkyLight(resolver: r, availability: a, refusing: false)
        check("private calls: parking off: no bridge call and no private Space, the freeze still there",
              !sky.bridgeAdd(windows: [3], toSpace: 1) && sky.createSpace() == nil && !sky.destroySpace(1)
              && !fakeSkyCalls.contains { $0.hasPrefix("init") || $0.hasPrefix("create") || $0.hasPrefix("destroy") } && sky.freeze() != nil, "\(fakeSkyCalls)")
        let none = SkyLight(resolver: FakePrivateResolver(), availability: .off, refusing: false)
        fakeSkyCalls = []
        check("private calls: nothing passed: nothing called", none.freeze() == nil && none.spaces(forWindows: [3]) == nil && fakeSkyCalls.isEmpty, "\(fakeSkyCalls)")
        do {
            let r = FakePrivateResolver()
            r.functions.remove("SLSSpaceCopyValues")
            let noSlot = SkyLight(resolver: r, availability: PrivateCalls.evaluate(r), refusing: false)
            fakeSkyCalls = []
            check("slot: off: no reservation is set or read, the freeze still there", !noSlot.reserveEdges(of: 7, left: 8, right: 8, top: 8, bottom: 8) && noSlot.reservedEdges(of: 7) == nil && !fakeSkyCalls.contains { $0.hasPrefix("reserve") || $0.hasPrefix("values") } && noSlot.freeze() != nil, "\(fakeSkyCalls)")
        }
    }

    // ---- the real resolver, made here only to see it refuse ----
    do {
        let real = RealPrivateResolver()
        let a = PrivateCalls.evaluate(real)
        check("private calls: the real resolver under MARGIN_APP_TESTS opens and finds nothing",
              !real.open(.skyLight) && real.function("SLSMainConnectionID", in: .skyLight) == nil && real.objcClass(PrivateCalls.addRemoveClass) == nil
              && !a.freeze && !a.spaces && !a.park && a.missing == ["SkyLight.framework", "WindowManagement.framework"], "\(a)")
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
        check("private calls: a shell with a fake resolver: its availability, its wrappers refusing", faked.privateCalls.park && faked.skyLight?.refuses == true)
    }
}
