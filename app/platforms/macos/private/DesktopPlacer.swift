// A window of Margin's own put in a Desktop that isn't its display's current Space
// (decisions/2026-12-21-windowed-apps-beneath.md): the backing under a windowed app's window, which macOS keeps on
// its Desktop while Margin's full-screen Space is the current one. AppKit orders a new window of Margin's into
// Margin's own Space, where it's drawn over every Desktop window whatever their order (measured, 27.3 26C62); the
// window server moves it (`SLSSpaceAddWindowsAndRemoveFromSpaces`, the screen cover's call: CoverSpace.swift). Only
// ever a window of this process: the call does nothing for another process's (the same measurement).
import AppKit

final class DesktopPlacer {
    private typealias MainConnectionID = @convention(c) () -> UInt32
    private typealias AddWindows = @convention(c) (UInt32, UInt64, CFArray, Int32) -> Void
    private let connection: MainConnectionID
    private let addWindows: AddWindows

    // Nil in the tests, off by `MarginWindowedApps` NO, or with either call missing: no windowed app is shown then.
    init?(_ resolver: PrivateResolver) {
        guard !PrivateCalls.inTests, UserDefaults.standard.object(forKey: "MarginWindowedApps") as? Bool != false,
              let cid = resolver.function("SLSMainConnectionID", in: .skyLight),
              let add = resolver.function("SLSSpaceAddWindowsAndRemoveFromSpaces", in: .skyLight) else { return nil }
        connection = unsafeBitCast(cid, to: MainConnectionID.self)
        addWindows = unsafeBitCast(add, to: AddWindows.self)
    }

    // `window` (ordered in, this process's) taken out of the Spaces it's in and put in `space`. The caller reads the
    // window's Spaces after: the call answers nothing.
    func place(_ window: Int, in space: UInt64) -> Bool {
        guard window > 0, space > 0 else { return false }
        let cid = connection()
        guard cid != 0 else { return false }
        addWindows(cid, space, [NSNumber(value: window)] as CFArray, 7)
        return true
    }
}
