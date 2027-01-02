import Foundation

nonisolated enum HostDestination {
    // Margin hosts apps on macOS 27 and later only, by process placement
    // (decisions/2026-12-18-hosting-needs-macos-27.md, decisions/2026-12-18-remove-route-before-27.md): every private
    // call that makes is there with the same signatures from 27.0 on. Before 27, nothing is hosted.
    static func hostsApps(_ version: OperatingSystemVersion) -> Bool {
        version.majorVersion >= 27
    }
    // This Mac's (what Margin's window and page do that only hosting needs: on from 27 too, hosting or not).
    static let hostsAppsHere = hostsApps(ProcessInfo.processInfo.operatingSystemVersion)
    // One Space for everything it hosts (`MarginWindows.Options.singleSpace`). Never in a test by itself.
    static let singleSpace: Bool = {
        #if arch(arm64)
        return !PrivateCalls.inTests && hostsAppsHere
        #else
        return false
        #endif
    }()
}
