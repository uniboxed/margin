// Chrome's and Edge's app side on the Mac (decisions/2026-12-18-browser-settings.md): what Settings › Browser says of
// each, read from the browser's own files (never written: the browser owns them) and from Margin's links, and the fixes
// Margin can make for it. One table row per browser (`ChromiumBrowser.all`); every check is the same for each.
//
// - Installed: LaunchServices knows its bundle id.
// - Registered (`hostFile`): its NativeMessagingHosts/com.unibox.margin.json names a connector that exists and allows
//   Margin's extension (margin-connector --install writes it: app/engines/chromium/src/lib.rs `host_files`).
// - Margin added and on (`extension`): a profile in its `Local State` whose Preferences or Secure Preferences has
//   Margin's extension id with no reason to be off. Any profile on: on.
// - Its toolbar in full screen (`toolbar`): View › Always Show Toolbar in Full Screen (`browser.show_fullscreen_toolbar`,
//   on unless turned off) in the profiles Margin is on in: shown over the page when any of them has it on.
// - Open outside Margin, linked: the shell's (a running browser Margin didn't start; a copy's link up).

import Foundation

nonisolated struct ChromiumBrowser: Sendable, Equatable {
    let id: String // its name in the library and the core (`chrome`, `edge`)
    let name: String
    let short: String
    let bundle: String
    let folder: String // its data, under ~/Library/Application Support
    let extensionsPage: String

    static let all = [
        ChromiumBrowser(id: "chrome", name: "Google Chrome", short: "Chrome", bundle: "com.google.Chrome", folder: "Google/Chrome", extensionsPage: "chrome://extensions"),
        ChromiumBrowser(id: "edge", name: "Microsoft Edge", short: "Edge", bundle: "com.microsoft.edgemac", folder: "Microsoft Edge", extensionsPage: "edge://extensions"),
    ]
    static func named(_ id: String) -> ChromiumBrowser? { all.first { $0.id == id } }
}

nonisolated enum ChromiumSetup {
    // Margin's extension's id (its manifest's fixed `key`) and its native messaging host's name: margin-chromium's.
    static let extensionId = "njeebbcmlenfopaecfbphgcfihbdmkec"
    static let hostName = "com.unibox.margin"

    // What the files say of one browser (`root`: Application Support; a test's own folder).
    struct Files: Equatable {
        var hostFile: String // ok, missing, other
        var extensionState: String // on, off, missing, unknown
        var profilesOn: Int
        var toolbar: String // hidden, shown, unknown
    }

    static func read(_ b: ChromiumBrowser, root: URL, connector: URL?) -> Files {
        let data = root.appendingPathComponent(b.folder)
        let (state, on, toolbar) = extensionState(data: data)
        return Files(hostFile: hostFile(data: data, connector: connector), extensionState: state, profilesOn: on, toolbar: toolbar)
    }

    // Its host file: ok (names a connector that exists, this build's when it has one, and allows Margin's extension),
    // other (another connector that exists: another copy of Margin.app), missing (none, unreadable, or naming none).
    static func hostFile(data: URL, connector: URL?) -> String {
        let file = data.appendingPathComponent("NativeMessagingHosts/\(hostName).json")
        guard let o = json(file), o["name"] as? String == hostName, let path = o["path"] as? String,
              FileManager.default.isExecutableFile(atPath: path) else { return "missing" }
        let origins = o["allowed_origins"] as? [String] ?? []
        guard origins.contains("chrome-extension://\(extensionId)/") else { return "missing" }
        if let connector, URL(fileURLWithPath: path).resolvingSymlinksInPath().path != connector.resolvingSymlinksInPath().path { return "other" }
        return "ok"
    }

    // Margin's extension in the browser's profiles: on in how many, and their toolbar setting.
    static func extensionState(data: URL) -> (state: String, profilesOn: Int, toolbar: String) {
        guard FileManager.default.fileExists(atPath: data.path) else { return ("missing", 0, "unknown") }
        guard let local = json(data.appendingPathComponent("Local State")),
              let cache = (local["profile"] as? [String: Any])?["info_cache"] as? [String: Any] else { return ("unknown", 0, "unknown") }
        var on = 0, added = 0
        var shown = false, read = false
        for folder in cache.keys.sorted() where !folder.isEmpty && !folder.contains("/") && folder != ".." {
            let dir = data.appendingPathComponent(folder)
            let prefs = json(dir.appendingPathComponent("Preferences"))
            let secure = json(dir.appendingPathComponent("Secure Preferences"))
            let entry = [secure, prefs].compactMap { settings(of: $0) }.first
            guard let entry else { continue }
            added += 1
            guard enabled(entry) else { continue }
            on += 1
            if let prefs {
                read = true
                let always = ((prefs["browser"] as? [String: Any])?["show_fullscreen_toolbar"] as? Bool) ?? true
                if always { shown = true }
            }
        }
        let state = on > 0 ? "on" : added > 0 ? "off" : "missing"
        return (state, on, on == 0 || !read ? "unknown" : shown ? "shown" : "hidden")
    }

    // Margin's entry in a preferences file's `extensions.settings`.
    private static func settings(of prefs: [String: Any]?) -> [String: Any]? {
        ((prefs?["extensions"] as? [String: Any])?["settings"] as? [String: Any])?[extensionId] as? [String: Any]
    }
    // On: no reason to be off (`disable_reasons`, a list or a bit set, empty or 0), and not the old `state` 0.
    static func enabled(_ entry: [String: Any]) -> Bool {
        if let state = entry["state"] as? Int, state == 0 { return false }
        switch entry["disable_reasons"] {
        case let n as Int: return n == 0
        case let list as [Any]: return list.isEmpty
        default: return true
        }
    }

    private static func json(_ url: URL) -> [String: Any]? {
        // (Preferences files run to a few MB at most; a larger one isn't read.)
        guard let attrs = try? FileManager.default.attributesOfItem(atPath: url.path), (attrs[.size] as? Int ?? 0) <= 32 << 20,
              let data = try? Data(contentsOf: url) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    // One browser as Settings › Browser takes it (settings-form.ts `BrowserFacts`).
    static func facts(_ b: ChromiumBrowser, installed: Bool, running: Bool, outside: Bool, linked: Bool, files: Files?) -> [String: Any] {
        var out: [String: Any] = ["id": b.id, "name": b.name, "short": b.short, "installed": installed]
        guard installed else { return out }
        out["running"] = running
        out["outside"] = outside
        out["linked"] = linked
        if let files {
            out["hostFile"] = files.hostFile
            out["extension"] = files.extensionState
            out["profiles"] = files.profilesOn
            out["toolbar"] = files.toolbar
        }
        return out
    }
}
