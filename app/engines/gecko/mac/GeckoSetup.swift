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

    // Which Firefox is started, looked up once a run: of those installed, the everyday one first, the one Margin's add-on is on
    // in; in none, the first there. (Its own channels keep an add-on Mozilla hasn't signed, the everyday one doesn't.)
    static let editions = browser.bundles
    static let bundle: String = {
        let there = editions.filter { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) != nil }
        let home = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Firefox")
        return edition(of: there, data: home) { Bundle(url: $0)?.bundleIdentifier }
    }()
    // How Margin starts it for its web items' windows: with a private one. (An ordinary first window brings back the windows of
    // the person's last run, where they chose that, and those would be Margin's then: decisions/2026-12-26-firefox-pages.md.)
    static func started(_ b: Browser) -> HostTarget.ItemBrowser {
        HostTarget.ItemBrowser(id: b.id, name: b.name, bundle: bundle, arguments: privately(), startsWithWindow: true, barred: CGSize(width: 500, height: 120))
    }
    // A private window at that address: Firefox started with it, or started once more as it runs (that start hands it over and
    // ends).
    static func privately(_ address: String? = nil) -> [String] { ["-private-window"] + (address.map { [$0] } ?? []) }
    static func edition(of there: [String], data: URL, bundle: (URL) -> String?) -> String {
        guard there.count > 1 else { return there.first ?? editions[0] }
        let ini = (try? String(contentsOf: data.appendingPathComponent("profiles.ini"), encoding: .utf8)) ?? ""
        let on = profiles(ini, data).filter { added(in: $0) == true }.compactMap { ranLast($0).flatMap(bundle) }
        return there.first(where: on.contains) ?? there[0]
    }
    // The Firefox a profile was last open in: `LastPlatformDir`, its app's Contents/Resources.
    static func ranLast(_ profile: URL) -> URL? {
        guard let ini = try? String(contentsOf: profile.appendingPathComponent("compatibility.ini"), encoding: .utf8),
              let line = ini.split(whereSeparator: \.isNewline).first(where: { $0.hasPrefix("LastPlatformDir=") }) else { return nil }
        return URL(fileURLWithPath: String(line.dropFirst(16))).deletingLastPathComponent().deletingLastPathComponent()
    }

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
