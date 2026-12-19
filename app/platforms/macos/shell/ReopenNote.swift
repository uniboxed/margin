// Margin's window back after an update: a Margin quitting because another build took its place (BundleWatch, or the
// SIGTERM scripts/app-swap.sh sends) with its own window open leaves a note in Application Support/Margin (`reopen`).
// The build that starts next, in the background (the installer's `--background`, or the extension handler's link start),
// takes a fresh note (`fresh` seconds old at most) as having been opened by the person: its window opened, as it was.
// Without it the new build ran with no window, and once Safari was gone it quit itself a minute later: Margin gone
// from under the person (the real Mac 2026-12-18 23:30:10–23:32:16). decisions/2026-12-18-install-reopens-margin.md.

import Foundation

enum ReopenNote {
    nonisolated static let fileName = "reopen"
    nonisolated static let fresh: TimeInterval = 120

    nonisolated static var defaultURL: URL {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Library/Application Support")
        return support.appendingPathComponent("Margin", isDirectory: true).appendingPathComponent(fileName)
    }

    // Left as a quit for an update begins, Margin's window open.
    nonisolated static func leave(url: URL = defaultURL) {
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? Data().write(to: url)
    }

    // Read once at a start (removed, fresh or not): whether a window was open as the last build quit for this one.
    nonisolated static func take(url: URL = defaultURL, now: Date = Date()) -> Bool {
        guard let at = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date else { return false }
        try? FileManager.default.removeItem(at: url)
        return now.timeIntervalSince(at) <= fresh
    }
}
