// Firefox's app side on the Mac: what Settings › Browser says of it (decisions/2026-12-18-browser-settings.md), as
// ChromiumSetup.swift does for Chrome and Edge: read from Firefox's own files, never written.
//
// - Registered (`hostFile`): Mozilla/NativeMessagingHosts/com.unibox.margin.json names a connector that exists and allows
//   Margin's add-on (margin-connector --install writes it: app/engines/gecko/src/lib.rs).
// - Margin added and on (`extension`): a profile of Firefox's (profiles.ini) whose extensions.json has Margin's add-on,
//   active. Any profile on: on.

import AppKit

nonisolated enum GeckoSetup {
    static let browser = Browsers.of(engine: "gecko")[0] // (Firefox: app/engines/browsers)
    static let id = browser.id, name = browser.name, addonsPage = browser.extensions ?? ""
    // Margin's add-on's id (its manifest's `browser_specific_settings`): margin-gecko's.
    static let extensionId = "margin@com.unibox.margin"

    // A running copy wins. Never go through profiles.ini to guess which edition last answered.
    static let editions = browser.bundles
    static let editionKey = "setup.edition." + id
    static var bundle: String {
        let there = editions.filter { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) != nil }
        let running = there.filter { !NSRunningApplication.runningApplications(withBundleIdentifier: $0).isEmpty }
        return edition(of: there, running: running, remembered: UserDefaults.standard.string(forKey: editionKey))
    }
    static func edition(of there: [String], running: [String], remembered: String?) -> String {
        if let open = there.first(where: running.contains) { return open }
        if let remembered, there.contains(remembered) { return remembered }
        return there.first ?? editions[0]
    }
    // How Margin starts it for its web items' windows: with a private one. (An ordinary first window brings back the windows of
    // the person's last run, where they chose that, and those would be Margin's then: decisions/2026-12-26-firefox-pages.md.)
    static func started(_ b: Browser) -> HostTarget.ItemBrowser {
        HostTarget.ItemBrowser(id: b.id, name: b.name, bundle: bundle, arguments: privately(), startsWithWindow: true, barred: CGSize(width: 500, height: 120))
    }
    // A private window at that address: Firefox started with it, or started once more as it runs (that start hands it over and
    // ends).
    static func privately(_ address: String? = nil) -> [String] { ["-private-window"] + (address.map { [$0] } ?? []) }
    static func read(root: URL, connector: URL?) -> ChromiumSetup.Files {
        let (state, on) = extensionState(data: root.appendingPathComponent("Firefox"))
        return ChromiumSetup.Files(hostFile: hostFile(root: root, connector: connector), extensionState: state, profilesOn: on)
    }

    static func hostFile(root: URL, connector: URL?) -> String {
        let file = root.appendingPathComponent("\(browser.hosts ?? "Mozilla")/NativeMessagingHosts/\(ChromiumSetup.hostName).json")
        return ChromiumSetup.hostFile(file, allowed: ("allowed_extensions", extensionId), connector: connector)
    }

    static func extensionState(data: URL) -> (state: String, profilesOn: Int) {
        guard let ini = try? String(contentsOf: data.appendingPathComponent("profiles.ini"), encoding: .utf8) else { return ("missing", 0) }
        var on = 0, added = 0, unread = 0
        for dir in profiles(ini, data) {
            guard FileManager.default.fileExists(atPath: extensions(dir).path) else { continue } // (never opened)
            guard ChromiumSetup.json(extensions(dir))?["addons"] is [[String: Any]] else { unread += 1; continue }
            guard let its = self.added(in: dir) else { continue }
            added += 1
            if its { on += 1 }
        }
        return (on > 0 ? "on" : added > 0 ? "off" : unread > 0 ? "unknown" : "missing", on)
    }

    // Whether Margin's add-on is on in that profile; nil: not added there.
    private static func added(in profile: URL) -> Bool? {
        let addons = ChromiumSetup.json(extensions(profile))?["addons"] as? [[String: Any]]
        return addons?.first { $0["id"] as? String == extensionId }.map { $0["active"] as? Bool == true }
    }
    private static func extensions(_ profile: URL) -> URL { profile.appendingPathComponent("extensions.json") }

    // The folders profiles.ini lists: `Path` in each `[Profile…]`, under Firefox's own folder unless `IsRelative=0`.
    static func profiles(_ ini: String, _ data: URL) -> [URL] {
        var out: [URL] = [], path: String?, relative = true, inProfile = false
        func ends() { if inProfile, let path, !path.isEmpty { out.append(relative ? data.appendingPathComponent(path) : URL(fileURLWithPath: path)) } }
        for line in ini.split(whereSeparator: \.isNewline).map({ $0.trimmingCharacters(in: .whitespaces) }) {
            if line.hasPrefix("[") {
                ends()
                (path, relative, inProfile) = (nil, true, line.hasPrefix("[Profile"))
            } else if line.hasPrefix("Path=") {
                path = String(line.dropFirst(5))
            } else if line == "IsRelative=0" {
                relative = false
            }
        }
        ends()
        return out
    }
}
