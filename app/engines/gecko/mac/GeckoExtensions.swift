// The add-ons turned on in the profile Margin's Firefox runs, for the page toolbar's Extensions panel and its pinned buttons
// (MarginWindowController `browserTool`): read from the profile's own files, never written, as ChromiumExtensions does.
//
// - The profile: one of profiles.ini's, the one that Firefox holds open (its lock on `.parentlock`).
// - Its extensions.json: every add-on, with its name, whether it's on and where its file is.
// - Whether it has a button, and its icon: its manifest, in that file (an .xpi: a zip).

import AppKit
import Foundation

nonisolated enum GeckoExtensions {
    static let prefix = "moz-extension:"
    static var data: URL { FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Firefox", isDirectory: true) }

    // (An add-on's id: `{…}` or `name@domain`, as Firefox takes them.)
    static func bare(_ id: String) -> String? {
        guard id.hasPrefix(prefix), case let its = id.dropFirst(prefix.count), (1...80).contains(its.count),
              its.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || "@._-{}".contains($0)) }) else { return nil }
        return String(its)
    }
    /// The name Firefox's buttons go by for an add-on (its `makeWidgetId`).
    static func widget(_ id: String) -> String {
        String((bare(id) ?? id).lowercased().map { $0.isASCII && ($0.isLetter || $0.isNumber || "_-".contains($0)) ? $0 : "_" })
    }

    /// Those with a button, by name; Margin's own and Firefox's built-in ones left out. Nil: the profile isn't known, or not
    /// readable.
    static func enabled(pid: pid_t, data: URL = data) -> [BrowserExtension]? {
        profile(pid: pid, data: data).flatMap(enabled(in:))
    }
    static func enabled(in profile: URL) -> [BrowserExtension]? {
        guard let all = addons(profile) else { return nil }
        return all.compactMap { addon -> BrowserExtension? in
            guard let id = addon["id"] as? String, id != GeckoSetup.extensionId, bare(prefix + id) != nil, addon["active"] as? Bool == true, addon["hidden"] as? Bool != true,
                  let manifest = manifest(addon), let action = (manifest["action"] ?? manifest["browser_action"]) as? [String: Any],
                  let name = name(addon), !name.isEmpty else { return nil }
            return BrowserExtension(id: prefix + id, name: name, waits: (action["default_popup"] as? String)?.isEmpty == false ? 4 : 1.2)
        }.sorted { ($0.name.lowercased(), $0.id) < ($1.name.lowercased(), $1.id) }
    }

    /// Its toolbar icon, from whichever profile has it: the same picture in all.
    static func icon(_ id: String, data: URL = data) -> SafariExtensionIcons.Icon? {
        guard let id = bare(id) else { return nil }
        for dir in profiles(data) {
            guard let addon = addons(dir)?.first(where: { $0["id"] as? String == id }), let manifest = manifest(addon) else { continue }
            let given = ["action", "browser_action", "page_action"].compactMap { (manifest[$0] as? [String: Any])?["default_icon"] } + [manifest["icons"] as Any]
            for one in given {
                if let path = SafariExtensionIcons.best(one), let bytes = file(addon, path), let image = NSImage(data: bytes), let made = SafariExtensionIcons.render(image) { return made }
            }
        }
        return nil
    }

    private static func profiles(_ data: URL) -> [URL] {
        (try? String(contentsOf: data.appendingPathComponent("profiles.ini"), encoding: .utf8)).map { GeckoSetup.profiles($0, data) } ?? []
    }
    private static func addons(_ dir: URL) -> [[String: Any]]? {
        (ChromiumSetup.json(dir.appendingPathComponent("extensions.json"))?["addons"] as? [[String: Any]])?.filter { $0["type"] as? String == "extension" && ($0["location"] as? String)?.hasPrefix("app-builtin") != true }
    }
    // Its name in the first of the person's languages it has one in, else its own.
    private static func name(_ addon: [String: Any]) -> String? {
        let locales = addon["locales"] as? [[String: Any]] ?? []
        let its = Locale.preferredLanguages.first.flatMap { language in
            locales.first { ($0["locales"] as? [String])?.contains { language.lowercased() == $0.lowercased() || language.lowercased().hasPrefix($0.lowercased() + "-") } == true }
        }
        return ((its?["name"] ?? (addon["defaultLocale"] as? [String: Any])?["name"]) as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// The profile that Firefox holds open: only one process can, and its lock says which.
    static func profile(pid: pid_t, data: URL) -> URL? {
        let all = profiles(data)
        return all.first { dir in
            let file = open(dir.appendingPathComponent(".parentlock").path, O_RDONLY)
            guard file >= 0 else { return false }
            defer { close(file) }
            var lock = flock(l_start: 0, l_len: 0, l_pid: 0, l_type: Int16(F_WRLCK), l_whence: Int16(SEEK_SET))
            return fcntl(file, F_GETLK, &lock) == 0 && lock.l_type != Int16(F_UNLCK) && lock.l_pid == pid
        }
    }

    private static func manifest(_ addon: [String: Any]) -> [String: Any]? {
        file(addon, "manifest.json").flatMap { try? JSONSerialization.jsonObject(with: $0, options: [.json5Allowed]) } as? [String: Any]
    }
    // A file of its own: in its .xpi, or in its folder (one loaded from there).
    private static func file(_ addon: [String: Any], _ path: String) -> Data? {
        guard let at = addon["path"] as? String, at.hasPrefix("/"), case let root = URL(fileURLWithPath: at) else { return nil }
        let name = path.hasPrefix("/") ? String(path.dropFirst()) : path.hasPrefix("./") ? String(path.dropFirst(2)) : path
        guard !name.isEmpty, !name.split(separator: "/").contains("..") else { return nil }
        guard root.hasDirectoryPath || (try? root.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true else { return ZipFile.read(name, in: root) }
        let file = root.appendingPathComponent(name)
        guard let size = (try? file.resourceValues(forKeys: [.fileSizeKey]))?.fileSize, size <= ZipFile.most else { return nil }
        return try? Data(contentsOf: file)
    }
}

// One file out of a zip, by its name: stored or deflated, as an .xpi has them. Nil: none, or not one this reads.
nonisolated enum ZipFile {
    static let most = 4 << 20

    static func read(_ name: String, in zip: URL) -> Data? {
        guard let all = try? Data(contentsOf: zip, options: .mappedIfSafe), all.count >= 22 else { return nil }
        func n(_ at: Int, _ bytes: Int) -> Int { at >= 0 && at + bytes <= all.count ? (0..<bytes).reduce(0) { $0 | Int(all[at + $1]) << (8 * $1) } : 0 }
        // (Its end: a record of 22 bytes, and a comment of up to 64 KB after it.)
        guard let end = stride(from: all.count - 22, through: max(0, all.count - 22 - 65_535), by: -1).first(where: { n($0, 4) == 0x0605_4b50 }) else { return nil }
        var at = n(end + 16, 4)
        for _ in 0..<n(end + 10, 2) {
            guard n(at, 4) == 0x0201_4b50 else { return nil }
            let long = n(at + 28, 2)
            guard at + 46 + long <= all.count else { return nil }
            if long == name.utf8.count, all[(at + 46)..<(at + 46 + long)].elementsEqual(name.utf8) {
                let method = n(at + 10, 2), packed = n(at + 20, 4), size = n(at + 24, 4), local = n(at + 42, 4)
                let from = local + 30 + n(local + 26, 2) + n(local + 28, 2)
                guard n(local, 4) == 0x0403_4b50, size <= most, packed <= most, from + packed <= all.count else { return nil }
                let bytes = all.subdata(in: from..<(from + packed))
                switch method {
                case 0: return bytes
                case 8: return size == 0 ? Data() : (try? (bytes as NSData).decompressed(using: .zlib)).map { $0 as Data } // (zlib's: plain deflate, as Apple has it)
                default: return nil
                }
            }
            at += 46 + long + n(at + 30, 2) + n(at + 32, 2)
        }
        return nil
    }
}
