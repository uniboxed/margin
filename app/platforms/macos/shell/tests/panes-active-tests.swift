// The record that gives a window the keys (PaneRecords.swift; `HostSystem.takesKeys`, at every switch), part of tests.swift's
// run: its bytes, and the launch check of its layout against the window server's own records of public events, as read on
// macOS 27.2.1 and 27.3; and what goes off when a call is missing (HostCalls' "panes active"): Margin fronts an app by
// Accessibility then. Nothing is posted here.
import AppKit
import Foundation

func panesActiveTests() {
    panesActiveRecordTests()
    panesActiveCallsTests()
}

// The window server's record of an AppKit-defined event (subtype 1, window 0x1234, data1 0x55, data2 0x66) made by
// NSEvent and read with SLEventRecordPointer on macOS 27.2.1 (26B131), 2026-11-21 (allfocus/ctl evdump): its first 0xa0
// bytes (the rest zero).
private let appKitRecordHex = """
00 00 00 00 f8 00 00 00 0d 00 00 00 00 00 00 00
00 00 00 00 00 00 00 00 00 00 00 00 00 b0 8e 40
00 00 00 00 00 00 00 00 00 00 00 00 00 b0 8e 40
00 00 00 00 00 00 00 00 00 00 00 00 34 12 00 00
00 00 00 00 00 00 00 00 81 71 01 00 f5 01 00 00
14 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
00 00 00 00 3f 00 00 00 00 00 00 00 00 00 00 00
00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
00 00 00 00 00 00 00 00 00 00 01 00 55 00 00 00
66 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
"""

private func bytes(_ hex: String) -> [UInt8] {
    let digits = Array(hex.filter { $0.isHexDigit })
    var out: [UInt8] = []
    var i = 0
    while i + 1 < digits.count { out.append(UInt8(String(digits[i...i + 1]), radix: 16)!); i += 2 }
    return out + [UInt8](repeating: 0, count: max(0, 0xf8 - out.count))
}

private func panesActiveRecordTests() {
    let down = PaneRecords.makeKey(window: 0x1_2345, down: true), up = PaneRecords.makeKey(window: 0x1_2345, down: false)
    check("keys' record: a left press (1) and release (2) in its window, byte 0x3a 0x10, its location unset (0xff × 16), nothing else",
          [(down, 1), (up, 2)].allSatisfy { r, type in
              r.count == 0x100 && r[4] == 0xf8 && r[8] == type && r[0x3a] == 0x10 && PaneRecords.int32(r, at: 0x3c) == 0x1_2345 && r[0x20..<0x30].allSatisfy { $0 == 0xff }
              && r.enumerated().allSatisfy { [4, 8, 0x3a, 0x3c, 0x3d, 0x3e].contains($0.offset) || (0x20..<0x30).contains($0.offset) || $0.element == 0 }
          })
    // The launch check: the real record (its window made the probe's), and a press and release made to the same layout.
    var real = bytes(appKitRecordHex)
    func probe(_ r: inout [UInt8], at i: Int = 0x3c) { for k in 0..<4 { r[i + k] = UInt8(truncatingIfNeeded: PaneRecords.probeWindow >> (8 * k)) } }
    probe(&real)
    func mouse(_ type: UInt8) -> [UInt8] { var b = [UInt8](repeating: 0, count: 0xf8); (b[4], b[8]) = (0xf8, type); probe(&b); return b }
    // (27.3's, 26C62: 0x120 bytes, every field where it was.)
    func longer(_ r: [UInt8]) -> [UInt8] { var b = r + [UInt8](repeating: 0, count: 0x120 - r.count); (b[4], b[5]) = (0x20, 0x01); return b }
    func with(_ r: [UInt8], _ change: (inout [UInt8]) -> Void) -> [UInt8] { var b = r; change(&b); return b }
    let press = mouse(1), release = mouse(2)
    let cases: [(what: String, appKit: [UInt8]?, down: [UInt8], up: [UInt8], says: String?)] = [
        ("as read on macOS 27.2.1: passes", real, press, release, nil),
        ("27.3's longer records: pass", longer(real), longer(press), longer(release), nil),
        ("one of the other length among them: off", longer(real), press, longer(release), "length"),
        ("a length not known: off", real, with(press) { $0[4] = 0xf0 }, release, "length"),
        ("the window's number elsewhere: off", with(real) { for k in 0..<4 { $0[0x3c + k] = 0 }; probe(&$0, at: 0x40) }, press, release, "window at 0x3c"),
        ("the subtype elsewhere: off", with(real) { ($0[0x8a], $0[0x8b]) = (0, 1) }, press, release, "subtype"),
        ("a release that isn't one: off", real, press, press, "type"),
        ("a record that didn't read: off", nil, press, release, "didn't read"),
        ("a short one: off", Array(real.prefix(0x80)), press, release, "shorter"),
    ]
    for c in cases {
        let got = PaneRecords.problem(appKit: c.appKit, down: c.down, up: c.up)
        check("keys' record: launch check: \(c.what)", c.says.map { got?.contains($0) == true } ?? (got == nil), got ?? "passes")
    }
    PaneRecords.length = 0x120
    let made = PaneRecords.makeKey(window: 77, down: true)
    PaneRecords.length = 0xf8
    check("keys' record: made as long as this Mac's say", made.count == 0x128 && made[4] == 0x20 && made[5] == 0x01 && made[8] == 1 && made[0x3a] == 0x10)
    let off = PaneRecords.active(window: 77, false), on = PaneRecords.active(window: 0x1_2345, true)
    check("keys' record: between two windows of one app: AppKit's own, off for the one, on for the other",
          off[8] == 13 && off[0x8a] == 2 && off[0x3c] == 77 && on[0x8a] == 1 && Array(on[0x3c..<0x40]) == [0x45, 0x23, 0x01, 0])
    check("keys' record: one is read as long as it says, never past a length known",
          longer(press).withUnsafeBytes { PaneRecords.copy($0.baseAddress!) }.count == 0x120 && press.withUnsafeBytes { PaneRecords.copy($0.baseAddress!) }.count == 0xf8)
    check("keys' record: launch check: never the real reader under the tests", HostCalls.recordsProblem(HostFakeResolver()) == "SLEventRecordPointer missing")
    // (A press with a higher number than the last the window server routed has its app ask for its window in front.)
    for (type, button) in [(CGEventType.leftMouseDown, CGMouseButton.left), (.leftMouseDragged, .left), (.leftMouseUp, .left), (.rightMouseDown, .right), (.otherMouseDown, .center)] {
        let e = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: CGPoint(x: 606, y: 349), mouseButton: button)!
        e.setIntegerValueField(.mouseEventNumber, value: 464)
        e.setIntegerValueField(.mouseEventClickState, value: 2)
        e.flags = .maskShift
        let its = PaneActivator.unordered(e)
        check("keys' record: a mouse event (\(type.rawValue)) given to a window under another: the lowest number, else as it came, its own left as it was",
              its?.getIntegerValueField(.mouseEventNumber) == -32768 && its?.type == type && its?.location == e.location && its?.getIntegerValueField(.mouseEventClickState) == 2
                  && its?.getIntegerValueField(.mouseEventButtonNumber) == Int64(button.rawValue) && its?.flags == e.flags && its?.timestamp == e.timestamp && e.getIntegerValueField(.mouseEventNumber) == 464)
    }
}

private func panesActiveCallsTests() {
    let base = PrivateCalls.evaluate(FakePrivateResolver()), all = HostCalls.evaluate(HostFakeResolver(), base: base)
    check("front calls: all there: on", all.panesActive && all.reasons["panes active"] == nil, "\(all)")
    for name in HostCalls.activeFunctions + HostCalls.processFunctions {
        let r = HostFakeResolver()
        r.functions.remove(name)
        let a = HostCalls.evaluate(r, base: base)
        check("front calls: no \(name): off, said; the host and the rest on", a.host && a.opens && !a.panesActive && a.reasons["panes active"] == "\(name) missing"
              && a.line(build: "b").hasSuffix("panes active off: \(name) missing"), "\(a)")
    }
    let shut = HostFakeResolver(), off = HostFakeResolver()
    shut.frameworks.remove(.hiServices)
    off.functions.remove(HostCalls.skyFunctions[0])
    let a = HostCalls.evaluate(shut, base: base), b = HostCalls.evaluate(off, base: base)
    check("front calls: HIServices not opened: off, the host on", a.host && !a.panesActive && a.reasons["panes active"]?.contains("HIServices.framework didn't open") == true, "\(a)")
    check("front calls: the host off: off with it", !b.panesActive && b.reasons["panes active"] == "the host is off", "\(b)")
    // The wrappers refuse under the tests: nothing posted, nothing read, nobody made the front one.
    let calls = HostPrivate(resolver: HostFakeResolver(), availability: all)
    check("front calls: the wrappers refuse under MARGIN_APP_TESTS", calls.hasPanesActive && calls.refuses && calls.post(PaneRecords.makeKey(window: 1, down: true), to: getpid()) == nil
          && calls.frontProcess() == nil && !calls.setFront(pid: getpid(), window: 1))
}
