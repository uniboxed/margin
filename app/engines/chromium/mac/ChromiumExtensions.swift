// The extensions turned on in one of Chrome's or Edge's profiles, for the page toolbar's Extensions panel and its pinned
// buttons (MarginWindowController `browserTool`): read from the profile's own files, never written, as Settings › Browser's
// checks are (ChromiumSetup.swift). No extension can ask its browser this without a permission to manage the others.
//
// - The profile: Margin's copy in it keeps its own id in the extension's storage (`dataMeta:link`), so the profile whose
//   storage has that id is the one; else the only one with Margin on.
// - Its Preferences and Secure Preferences: `extensions.settings`, one entry each, with its manifest (one loaded from a
//   folder of the person's has only the folder).

import AppKit
import Foundation

nonisolated enum ChromiumExtensions {
    static let prefix = "chrome-extension:"
    static var support: URL { FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support", isDirectory: true) }

    /// Brave's Shields: what it blocks on a site. Listed and pinned as an extension is, by the id of Brave's own part for it;
    /// its button is in the address field (ChromiumToolbar.swift), and called so in every language.
    static let shields = BrowserExtension(id: prefix + "mnojpmjdmbbfmejpflffifhffcmidifd", name: "Brave Shields", waits: 4)

    static func isId(_ id: String) -> Bool { bare(id) != nil }
    private static func bare(_ id: String) -> String? {
        guard id.hasPrefix(prefix), case let its = id.dropFirst(prefix.count), its.count == 32, its.allSatisfy({ ("a"..."p").contains($0) }) else { return nil }
        return String(its)
    }

    /// Those with a button, by name; Margin's own and the browser's built-in ones left out. Nil: the profile isn't known, or
    /// not readable. `copy`: the id Margin's copy in it goes by.
    static func enabled(_ browser: ChromiumBrowser, copy: String, root: URL = support) -> [BrowserExtension]? {
        guard let dir = profile(browser, copy: copy, root: root), let all = entries(dir) else { return nil }
        return (browser.isBrave ? [shields] : []) + all.compactMap { id, entry -> BrowserExtension? in
            guard id != ChromiumSetup.extensionId, isId(prefix + id), ChromiumSetup.enabled(entry), ![5, 10].contains(entry["location"] as? Int ?? 0),
                  let (manifest, folder) = manifest(id, entry, dir) else { return nil }
            let actions = ["action", "browser_action", "page_action"].compactMap { manifest[$0] as? [String: Any] }
            guard !actions.isEmpty, let name = SafariExtensions.name(manifest, in: folder)?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty else { return nil }
            let popup = actions.contains { ($0["default_popup"] as? String)?.isEmpty == false }
            return BrowserExtension(id: prefix + id, name: name, waits: popup ? 4 : manifest["side_panel"] != nil ? 2 : 1.2)
        }.sorted { ($0.name.lowercased(), $0.id) < ($1.name.lowercased(), $1.id) }
    }

    /// Whether that profile is set to open the last windows again as the browser starts ("Continue where you left off", alone or
    /// with pages of its own). In the signed file where the person set it; nothing set: as the browser does by itself.
    static func opensLast(_ browser: ChromiumBrowser, copy: String, root: URL = support) -> Bool {
        guard let dir = profile(browser, copy: copy, root: root) else { return browser.isBrave }
        let set = ["Preferences", "Secure Preferences"].compactMap { file in
            (ChromiumSetup.json(dir.appendingPathComponent(file))?["session"] as? [String: Any])?["restore_on_startup"] as? Int
        }
        return set.isEmpty ? browser.isBrave : set.contains(1) || set.contains(6)
    }

    /// Its toolbar icon, from whichever profile has it: the same picture in all.
    static func icon(_ id: String, root: URL = support) -> SafariExtensionIcons.Icon? {
        guard id != shields.id else { // (Brave's own picture for it: its app's)
            let app = ChromiumBrowser.all.first(where: \.isBrave).flatMap { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0.bundle) }
            return app.flatMap { SafariExtensionIcons.render(NSWorkspace.shared.icon(forFile: $0.path)) }
        }
        guard let id = bare(id) else { return nil }
        for browser in ChromiumBrowser.all {
            for dir in ChromiumSetup.profiles(data: root.appendingPathComponent(browser.folder)) {
                guard let entry = entries(dir)?[id], let (manifest, folder) = manifest(id, entry, dir),
                      let file = SafariExtensionIcons.picture(manifest, in: folder), let image = NSImage(contentsOf: file) else { continue }
                if let made = SafariExtensionIcons.render(image) { return made }
            }
        }
        return nil
    }

    // Every entry of the profile's, the signed file's first. Nil: neither file.
    private static func entries(_ dir: URL) -> [String: [String: Any]]? {
        let files = ["Preferences", "Secure Preferences"].compactMap { ChromiumSetup.json(dir.appendingPathComponent($0)) }
        guard !files.isEmpty else { return nil }
        return files.reduce(into: [:]) { out, prefs in for (id, e) in ChromiumSetup.entries(of: prefs) { if let e = e as? [String: Any] { out[id] = e } } }
    }
    private static func manifest(_ id: String, _ entry: [String: Any], _ dir: URL) -> (manifest: [String: Any], folder: URL)? {
        guard let path = entry["path"] as? String, !path.isEmpty else { return nil }
        let all = dir.appendingPathComponent("Extensions", isDirectory: true)
        let folder = path.hasPrefix("/") ? URL(fileURLWithPath: path, isDirectory: true) : all.appendingPathComponent(path, isDirectory: true).standardizedFileURL
        guard path.hasPrefix("/") || folder.path.hasPrefix(all.standardizedFileURL.path + "/") else { return nil }
        // (The browser's own copy has its name in the browser's language.)
        guard let manifest = entry["manifest"] as? [String: Any] ?? SafariExtensionIcons.json(folder.appendingPathComponent("manifest.json")) else { return nil }
        return (manifest, folder)
    }

    /// The folder of the profile Margin's copy `copy` is in.
    static func profile(_ browser: ChromiumBrowser, copy: String, root: URL) -> URL? {
        let on = ChromiumSetup.profiles(data: root.appendingPathComponent(browser.folder)).filter { entries($0)?[ChromiumSetup.extensionId].map(ChromiumSetup.enabled) == true }
        let id = Data(copy.utf8)
        guard copy.count >= 8 else { return on.count == 1 ? on[0] : nil }
        let its = on.filter { dir in
            let store = dir.appendingPathComponent("Local Extension Settings/\(ChromiumSetup.extensionId)", isDirectory: true)
            let files = (try? FileManager.default.contentsOfDirectory(at: store, includingPropertiesForKeys: [.fileSizeKey])) ?? []
            return files.contains { f in
                guard ["log", "ldb"].contains(f.pathExtension), let size = (try? f.resourceValues(forKeys: [.fileSizeKey]))?.fileSize, size <= 64 << 20 else { return false }
                return (try? Data(contentsOf: f, options: .mappedIfSafe))?.range(of: id) != nil
            }
        }
        return its.count == 1 ? its[0] : on.count == 1 ? on[0] : nil
    }
}
