// Margin's window back after an update: a Margin quitting because another build took its place (BundleWatch, or the
// SIGTERM scripts/app-swap.sh sends) with its own window open leaves a note in Application Support/Margin (`reopen`).
// The build that starts next, in the background (the installer's `--background`, or the extension handler's link start),
// takes a fresh note (`fresh` seconds old at most) as having been opened by the person: its window opened, as it was.
// Without it the new build ran with no window, and once Safari was gone it quit itself a minute later: Margin gone
// from under the person (the real Mac 2026-12-18 23:30:10–23:32:16). decisions/2026-12-18-install-reopens-margin.md.
//
// The same note is left when Margin is asked for while it's still ending (its Dock icon clicked, a link in another app:
// AppDelegate `wanted`), with the links' addresses in it: the one started after it opens its window and them.

import Foundation

enum ReopenNote {
    nonisolated static let fileName = "reopen"
    nonisolated static let fresh: TimeInterval = 120

    nonisolated static var defaultURL: URL {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Library/Application Support")
        return support.appendingPathComponent("Margin", isDirectory: true).appendingPathComponent(fileName)
    }

    // Left as a quit for an update begins, Margin's window open; or as something is asked of a Margin on its way out
    // (`links`: addresses to open, after those it has already).
    nonisolated static func leave(links: [String] = [], url: URL = defaultURL) {
        let all = self.links(at: url) + links
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        // (Its owner's alone to read: addresses.)
        FileManager.default.createFile(atPath: url.path, contents: all.isEmpty ? Data() : try? JSONEncoder().encode(all), attributes: [.posixPermissions: 0o600])
    }
    nonisolated private static func links(at url: URL) -> [String] {
        (try? Data(contentsOf: url)).flatMap { try? JSONDecoder().decode([String].self, from: $0) } ?? []
    }

    // Read once at a start (removed, fresh or not): the links left with it; nil: nothing was left for this start.
    nonisolated static func take(url: URL = defaultURL, now: Date = Date()) -> [String]? {
        guard let at = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date else { return nil }
        let left = links(at: url)
        try? FileManager.default.removeItem(at: url)
        return now.timeIntervalSince(at) <= fresh ? left : nil
    }
}
