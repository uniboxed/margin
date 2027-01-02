// Chrome's, Edge's and Brave's app side on the Mac (decisions/2026-12-18-browser-settings.md): what Settings › Browser says of
// each, read from the browser's own files (never written: the browser owns them) and from Margin's links, and the fixes
// Margin can make for it. One row per browser (`ChromiumBrowser.all`, of app/engines/browsers); every check is the same for each.
//
// - Installed: LaunchServices knows its bundle id.
// - Registered (`hostFile`): the NativeMessagingHosts/com.unibox.margin.json it reads (Brave reads Chrome's) names a connector that exists and allows
//   Margin's extension (margin-connector --install writes it: app/engines/chromium/src/lib.rs `host_files`).
// - Margin added and on (`extension`): a profile in its `Local State` whose Preferences or Secure Preferences has
//   Margin's extension id with no reason to be off. Any profile on: on.
// - Open outside Margin, linked: the shell's (a running browser Margin didn't start; a copy's link up).

import Foundation

nonisolated struct ChromiumBrowser: Sendable, Equatable {
    let id: String // its name in the library and the core (`chrome`, `edge`)
    let name: String
    let short: String
    let bundle: String
    let folder: String // its data, under ~/Library/Application Support
    let hosts: String // the folder it looks for host files under, there too (Brave's: Chrome's)
    let extensionsPage: String

    static let all = Browsers.of(engine: "chromium").compactMap { b in
        b.data.map { ChromiumBrowser(id: b.id, name: b.app, short: b.name, bundle: b.bundle, folder: $0, hosts: b.hosts ?? $0, extensionsPage: b.extensions ?? "") }
    }
    static func named(_ id: String) -> ChromiumBrowser? { all.first { $0.id == id } }
    // Brave has what the others don't: its Shields, from a button in its address field (ChromiumExtensions `shields`), and
    // "Continue where you left off" until the person sets another start.
    var isBrave: Bool { id == "brave" }

    // How Margin starts one for its web items' windows: with none of its own.
    static func started(_ b: Browser) -> HostTarget.ItemBrowser {
        HostTarget.ItemBrowser(id: b.id, name: b.name, bundle: b.bundle, arguments: ["--no-startup-window"], readsWords: true)
    }
}

nonisolated enum ChromiumSetup {
    // Margin's extension's id (its manifest's fixed `key`) and its native messaging host's name: margin-chromium's.
    static let extensionId = "njeebbcmlenfopaecfbphgcfihbdmkec"
    static let store = URL(string: "https://chromewebstore.google.com/detail/\(extensionId)")
    static let hostName = "com.unibox.margin"

    // What the files say of one browser (`root`: Application Support; a test's own folder).
    struct Files: Equatable {
        var hostFile: String // ok, missing, other
        var extensionState: String // on, off, missing, unknown
        var profilesOn: Int
    }

    static func read(_ b: ChromiumBrowser, root: URL, connector: URL?) -> Files {
        let data = root.appendingPathComponent(b.folder)
        let (state, on) = extensionState(data: data)
        return Files(hostFile: hostFile(data: root.appendingPathComponent(b.hosts), connector: connector), extensionState: state, profilesOn: on)
    }

    // Its host file: ok (names a connector that exists, this build's when it has one, and allows Margin's extension),
    // other (another connector that exists: another copy of Margin.app), missing (none, unreadable, or naming none).
    // (`data`: the folder it looks in, `hosts`.)
    static func hostFile(data: URL, connector: URL?) -> String {
        hostFile(data.appendingPathComponent("NativeMessagingHosts/\(hostName).json"), allowed: ("allowed_origins", "chrome-extension://\(extensionId)/"), connector: connector)
    }
    // (`allowed`: the file's list of who may start it, and Margin's extension as that browser names it.)
    static func hostFile(_ file: URL, allowed: (list: String, its: String), connector: URL?) -> String {
        guard let o = json(file), o["name"] as? String == hostName, let path = o["path"] as? String,
              FileManager.default.isExecutableFile(atPath: path) else { return "missing" }
        guard (o[allowed.list] as? [String] ?? []).contains(allowed.its) else { return "missing" }
        if let connector, URL(fileURLWithPath: path).resolvingSymlinksInPath().path != connector.resolvingSymlinksInPath().path { return "other" }
        return "ok"
    }

    // Margin's extension in the browser's profiles: on in how many.
    static func extensionState(data: URL) -> (state: String, profilesOn: Int) {
        guard FileManager.default.fileExists(atPath: data.path) else { return ("missing", 0) }
        guard let local = json(data.appendingPathComponent("Local State")),
              let cache = (local["profile"] as? [String: Any])?["info_cache"] as? [String: Any] else { return ("unknown", 0) }
        var on = 0, added = 0
        for dir in profiles(cache, data) {
            let prefs = json(dir.appendingPathComponent("Preferences"))
            let secure = json(dir.appendingPathComponent("Secure Preferences"))
            let entry = [secure, prefs].compactMap { settings(of: $0) }.first
            guard let entry else { continue }
            added += 1
            if enabled(entry) { on += 1 }
        }
        return (on > 0 ? "on" : added > 0 ? "off" : "missing", on)
    }

    private static func profiles(_ cache: [String: Any], _ data: URL) -> [URL] {
        cache.keys.sorted().filter { !$0.isEmpty && !$0.contains("/") && $0 != ".." }.map { data.appendingPathComponent($0) }
    }
    // The folders of a browser's profiles.
    static func profiles(data: URL) -> [URL] {
        ((json(data.appendingPathComponent("Local State"))?["profile"] as? [String: Any])?["info_cache"] as? [String: Any]).map { profiles($0, data) } ?? []
    }

    // Margin's entry in a preferences file's `extensions.settings`.
    private static func settings(of prefs: [String: Any]?) -> [String: Any]? { entries(of: prefs)[extensionId] as? [String: Any] }
    static func entries(of prefs: [String: Any]?) -> [String: Any] { ((prefs?["extensions"] as? [String: Any])?["settings"] as? [String: Any]) ?? [:] }
    // On: no reason to be off (`disable_reasons`, a list or a bit set, empty or 0), and not the old `state` 0.
    static func enabled(_ entry: [String: Any]) -> Bool {
        if let state = entry["state"] as? Int, state == 0 { return false }
        switch entry["disable_reasons"] {
        case let n as Int: return n == 0
        case let list as [Any]: return list.isEmpty
        default: return true
        }
    }

    static func json(_ url: URL) -> [String: Any]? {
        // (Preferences files run to a few MB at most; a larger one isn't read.)
        guard let attrs = try? FileManager.default.attributesOfItem(atPath: url.path), (attrs[.size] as? Int ?? 0) <= 32 << 20,
              let data = try? Data(contentsOf: url) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    // One browser as Settings › Browser takes it (settings-form.ts `BrowserFacts`).
    static func facts(_ b: ChromiumBrowser, installed: Bool, running: Bool, outside: Bool, linked: Bool, files: Files?) -> [String: Any] {
        facts(id: b.id, name: b.name, short: b.short, installed: installed, running: running, outside: outside, linked: linked, files: files)
    }
    static func facts(id: String, name: String, short: String, installed: Bool, running: Bool, outside: Bool, linked: Bool, files: Files?) -> [String: Any] {
        var out: [String: Any] = ["id": id, "name": name, "short": short, "installed": installed]
        guard installed else { return out }
        out["running"] = running
        out["outside"] = outside
        out["linked"] = linked
        if let files {
            out["hostFile"] = files.hostFile
            out["extension"] = files.extensionState
            out["profiles"] = files.profilesOn
        }
        return out
    }
}
