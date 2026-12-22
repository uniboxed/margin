// A real Space change asked of the Dock: the events a trackpad swipe sends it, one Space per swipe, with next to no
// travel and a fast fling, so it changes at once with nothing to animate (measured on 27.3, 2026-12-22: two Spaces
// over in 71 ms; decisions/2026-12-21-windowed-apps-beneath.md). Only for leaving Margin's Space for an app of a
// Desktop drawn beneath it: macOS counts that Desktop as shown, so it doesn't change Space for the app itself. The
// window server's own selection (HostCalls `setCurrent`) isn't a change to the Dock, and leaves Margin's windows drawn
// over that Desktop.
//
// The event's type and fields are private (docs/PRIVATE-APIS.md row 58); posting one needs the Accessibility access
// Margin has. Since macOS 27 the Dock takes one only with the trackpad's own HID records in it. That form, and the
// values that leave no animation, are from InstantSpaceSwitcher (github.com/jurplel/InstantSpaceSwitcher):
//
// MIT License. Copyright (c) 2026 jurplel. Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal in the Software without restriction,
// including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following
// conditions: The above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
// INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
// IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN
// ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
// DEALINGS IN THE SOFTWARE.
import AppKit

nonisolated enum DockSwipe {
    enum Phase: Int64, CaseIterable { case began = 1, changed = 2, ended = 4 }
    private static let travel = 0.000016 // the least a 16.16 number holds: nothing to animate
    private static let fling = 9999.0

    // One Space to the right or left. The display changed is the one under the events' place: `at`, never the pointer's
    // (which isn't moved). Every event made before any is sent: never half a swipe.
    static func post(right: Bool, at place: CGPoint) -> Bool {
        guard !PrivateCalls.inTests, UserDefaults.standard.object(forKey: "MarginDockSwipe") as? Bool != false,
              CGPreflightPostEventAccess() else { return false }
        // (A swipe's direction follows the person's scroll setting, as their fingers' would.)
        let natural = UserDefaults.standard.object(forKey: "com.apple.swipescrolldirection") as? Bool ?? true
        let sign = right == natural ? -1.0 : 1.0
        var events: [CGEvent] = []
        for phase in Phase.allCases {
            guard let swipe = event(phase, sign: sign, at: place), let gesture = CGEvent(source: nil) else { return false }
            set(gesture, 55, Int64(29))
            gesture.location = place
            events += [swipe, gesture]
        }
        for e in events { e.post(tap: .cgSessionEventTap) }
        return true
    }

    private static func set(_ e: CGEvent, _ field: UInt32, _ value: Int64) { CGEventField(rawValue: field).map { e.setIntegerValueField($0, value: value) } }
    private static func set(_ e: CGEvent, _ field: UInt32, _ value: Double) { CGEventField(rawValue: field).map { e.setDoubleValueField($0, value: value) } }

    private static func event(_ phase: Phase, sign: Double, at place: CGPoint) -> CGEvent? {
        guard let e = CGEvent(source: nil) else { return nil }
        let now = mach_absolute_time(), speed = phase == .ended ? sign * fling : 0
        set(e, 55, Int64(30)) // the Dock's
        set(e, 110, Int64(23)) // a Dock swipe
        set(e, 132, phase.rawValue)
        set(e, 134, phase.rawValue)
        set(e, 123, Int64(1)) // horizontal
        set(e, 124, sign * travel)
        set(e, 125, 0.1)
        set(e, 138, 3.0)
        set(e, 169, Double(now))
        if speed != 0 { set(e, 129, speed) }
        e.location = place
        guard let plain = e.data as Data?, let whole = joined(plain, records(phase, progress: sign * travel, speed: speed, time: now)) else { return nil }
        return CGEvent(withDataAllocator: nil, data: whole as CFData)
    }

    // The event's own bytes (its form 2) with the HID records after them: their length and their field, 4205.
    static func joined(_ event: Data, _ records: Data) -> Data? {
        guard event.starts(with: [0, 0, 0, 2]), records.count <= 0xFFFF else { return nil }
        var out = event
        for v in [UInt16(records.count), 4205] { withUnsafeBytes(of: v.bigEndian) { out.append(contentsOf: $0) } }
        out.append(records)
        return out
    }

    // The trackpad's records: a header, the swipe, and as it ends its speed. Numbers little-endian, distances 16.16.
    static func records(_ phase: Phase, progress: Double, speed: Double, time: UInt64) -> Data {
        var out = Data()
        func add<T: FixedWidthInteger>(_ v: T) { withUnsafeBytes(of: v.littleEndian) { out.append(contentsOf: $0) } }
        func fixed(_ v: Double) -> Int32 {
            let f = Int32(v * 65536)
            return f == 0 && v != 0 ? (v > 0 ? 1 : -1) : f
        }
        let ends = phase == .ended
        add(time); add(UInt64(0)); add(UInt32(0)); add(UInt32(0)); add(UInt32(ends ? 2 : 1)) // when, sender, options, attributes, records
        add(UInt32(40)); add(UInt32(23)); add(UInt32(phase.rawValue) << 24); add(UInt32(0)) // size, a fluid touch gesture, phase, depth
        add(fixed(0.1)); add(Int32(0)); add(Int32(0)); add(UInt32(0)) // place x, y, z, swipe mask
        add(UInt16(1)); add(UInt16(3)); add(fixed(progress)) // horizontal, the Dock's, how far
        if ends {
            add(UInt32(28)); add(UInt32(9)); add(UInt32(0)); add(UInt32(1)) // size, a velocity, options, depth 1
            add(fixed(speed)); add(Int32(0)); add(Int32(0))
        }
        return out
    }
}
