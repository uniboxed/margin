import Foundation

// The shell chooses where Margin lives. A guest can be an ordinary,
// resizable window in either kind of Space. Only a full-screen destination
// can ever participate in tile management.
enum HostDestination: Equatable {
    case fullScreen(UInt64)
    case desktop(UInt64)

    // Margin hosts apps on macOS 27 and later only, by process placement and the single full-screen Space
    // (decisions/2026-12-18-hosting-needs-macos-27.md, decisions/2026-12-18-remove-route-before-27.md): every private
    // call that route makes is there with the same signatures from 27.0 on, and the Dock takes the same add-tile
    // request. Before 27, nothing is hosted.
    static func hostsApps(_ version: OperatingSystemVersion) -> Bool {
        version.majorVersion >= 27
    }
    // This Mac's (what Margin's window and page do that only hosting needs: on from 27 too, hosting or not).
    static let hostsAppsHere = hostsApps(ProcessInfo.processInfo.operatingSystemVersion)

    init?(system: HostSystem, window: Int, space: UInt64, allowDesktop: Bool) {
        guard space != 0, window > 0, system.spaces(window: window)?.contains(space) == true else { return nil }
        switch system.spaceType(space) {
        case ManagedSpace.fullScreenType: self = .fullScreen(space)
        case ManagedSpace.desktopType where allowDesktop: self = .desktop(space)
        default: return nil
        }
    }

    var space: UInt64 {
        switch self {
        case .desktop(let id), .fullScreen(let id): return id
        }
    }
}
