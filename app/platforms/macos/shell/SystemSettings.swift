// The pages of System Settings Margin sends people to.

import AppKit

enum SystemSettings: String {
    // Where macOS keeps Margin's permission to place other apps' windows: its Accessibility list, and from 27.3, whose list
    // takes only apps Apple has named, the override beside it (SafariAX `askOnce`). That one has no address of its own.
    case accessibility, protection
    case desktop // Desktop & Dock
    case intelligence
    case screenTime // Screen Time, which can keep Safari from opening private windows

    static var access: SystemSettings { if #available(macOS 27.3, *) { .protection } else { .accessibility } }

    private var address: String {
        switch self {
        case .accessibility: "com.apple.settings.PrivacySecurity.extension?Privacy_Accessibility"
        case .protection: "com.apple.settings.PrivacySecurity.extension"
        case .desktop: "com.apple.Desktop-Settings.extension"
        case .intelligence: "com.apple.Siri-Settings.extension"
        case .screenTime: "com.apple.Screen-Time-Settings.extension"
        }
    }
    func open() {
        guard !PrivateCalls.inTests, let url = URL(string: "x-apple.systempreferences:" + address) else { return }
        Diagnostics.note("System Settings opened: \(rawValue)")
        NSWorkspace.shared.open(url)
    }
}
