import Foundation

// The shell chooses where Margin lives. A guest can be an ordinary,
// resizable window in either kind of Space. Only a full-screen destination
// can ever participate in tile management.
enum HostDestination: Equatable {
    case fullScreen(UInt64)
    case desktop(UInt64)

    static func requiresProcessPlacement(_ version: OperatingSystemVersion) -> Bool {
        version.majorVersion > 27 || (version.majorVersion == 27 && version.minorVersion >= 3)
    }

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
