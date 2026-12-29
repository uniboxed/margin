// The app's own login item asks for its window. The launch agent watches for a
// browser, independently, and never counts as a request to show that window.
import Foundation
import ServiceManagement

enum WindowLogin {
    // Older builds without the helper registered this same service for a quiet start.
    // An existing registration alone must not open a window for that person.
    private static let key = "MarginWindowAtLogin"
    static var wanted: Bool { UserDefaults.standard.bool(forKey: key) }
    static var state: (on: Bool, needsApproval: Bool) {
        let status = SMAppService.mainApp.status
        return (wanted && status == .enabled, wanted && status == .requiresApproval)
    }
    static func set(_ on: Bool) {
        guard !PrivateCalls.inTests else { return }
        let service = SMAppService.mainApp
        do {
            if on && service.status != .enabled { try service.register() }
            if !on && service.status != .notRegistered { try service.unregister() }
            UserDefaults.standard.set(on, forKey: key)
        } catch {
            Diagnostics.warn("Couldn’t change whether Margin opens a window at login")
        }
    }
    static func show() {
        if !PrivateCalls.inTests { SMAppService.openSystemSettingsLoginItems() }
    }
}
