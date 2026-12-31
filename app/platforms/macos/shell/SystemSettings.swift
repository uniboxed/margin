// The pages of System Settings Margin sends people to.

import AppKit

enum SystemSettings: String {
    // Where macOS keeps Margin's permission to place other apps' windows: its Accessibility list, and from 27.3, whose list
    // takes only apps Apple has named, the override beside it (SafariAX `askOnce`). Both answer to the same address.
    case accessibility, protection
    case desktop // Desktop & Dock
    case intelligence
    case screenTime // Screen Time, which can keep Safari from opening private windows

    static var access: SystemSettings { if #available(macOS 27.3, *) { .protection } else { .accessibility } }

    static func name(for version: OperatingSystemVersion) -> String {
        if version.majorVersion < 27 { return "Accessibility" }
        if version.majorVersion == 27 && version.minorVersion < 3 { return "Device Control and Data Access" }
        return "System & App Protection Override"
    }
    static var accessName: String { name(for: ProcessInfo.processInfo.operatingSystemVersion) }

    static let bundle = "com.apple.systempreferences"

    // On a release where the direct address ceases to work, keep the route through Privacy & Security.
    static let direct = true
    private var address: String {
        switch self {
        case .accessibility: "com.apple.settings.PrivacySecurity.extension?Privacy_Accessibility"
        case .protection: Self.direct ? "com.apple.settings.PrivacySecurity.extension?Privacy_Accessibility" : "com.apple.settings.PrivacySecurity.extension"
        case .desktop: "com.apple.Desktop-Settings.extension"
        case .intelligence: "com.apple.Siri-Settings.extension"
        case .screenTime: "com.apple.Screen-Time-Settings.extension"
        }
    }
    func open() {
        guard !PrivateCalls.inTests, let url = URL(string: "x-apple.systempreferences:" + address) else { return }
        Diagnostics.note("System Settings opened: \(rawValue)")
        OpensOver.app(Self.bundle) { NSWorkspace.shared.open(url) }
    }
}
