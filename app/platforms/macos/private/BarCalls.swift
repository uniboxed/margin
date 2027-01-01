// The menu bar out of sight on one Desktop alone, as in an app's own full screen, and back: how much of it macOS shows there,
// by that Desktop's number (docs/PRIVATE-APIS.md, row 70). No setting of the person's is touched, every other Desktop and display
// keeps its bar, the pointer goes through to what's under it, and macOS shows it again by itself once Margin's process ends,
// however that ends (27.3, 2027-01-01). AppKit keeps windows below the bar's line all the same: to it the bar is there.
import Foundation

nonisolated final class BarCalls: @unchecked Sendable {
    static let shared = BarCalls()
    private typealias Shows = @convention(c) (Int32, UInt64, Float) -> Int32
    private let connection: Int32, shows: Shows

    private init?() {
        guard HostDestination.hostsAppsHere, !PrivateCalls.inTests, !PublicOnly.on, !PublicOnly.lost.contains(.spaces),
              let sky = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY),
              let main = privateSymbol("SLSMainConnectionID", in: sky), let its = privateSymbol("SLSSetMenuBarSystemOverrideAlpha", in: sky) else { return nil }
        connection = unsafeBitCast(main, to: (@convention(c) () -> Int32).self)()
        shows = unsafeBitCast(its, to: Shows.self)
        guard connection != 0 else { return nil }
    }
    // `much`: 0 none of it, 1 all; below 0: as macOS has it. (0 for a Desktop is every one there is: never asked.)
    func show(_ much: Float, on space: UInt64) -> Bool { space != 0 && shows(connection, space, much) == 0 }
}
