// Margin's window back after an update: a Margin quitting because another build took its place (BundleWatch, or the
// SIGTERM scripts/app-swap.sh sends) with its own window open leaves a note in Application Support/Margin (`reopen`).
// The build that starts next, in the background (the installer's `--background`, or the extension handler's link start),
// takes a fresh note (`fresh` seconds old at most) as having been opened by the person: its window opened, as it was.
// Without it the new build ran with no window, and once Safari was gone it quit itself a minute later: Margin gone
// from under the person (the real Mac 2026-12-18 23:30:10–23:32:16). decisions/2026-12-18-install-reopens-margin.md.
//
// The same note is left when Margin is asked for while it's still ending (its Dock icon clicked, a link in another app:
// `Ending`), with the links' addresses in it: the one started after it opens its window and them.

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
    // (`links`: every address to open).
    nonisolated static func leave(links: [String] = [], url: URL = defaultURL) {
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        // (Its owner's alone to read: addresses.)
        FileManager.default.createFile(atPath: url.path, contents: links.isEmpty ? Data() : try? JSONEncoder().encode(links), attributes: [.posixPermissions: 0o600])
    }

    // Read once at a start (removed, fresh or not): the links left with it; nil: nothing was left for this start.
    nonisolated static func take(url: URL = defaultURL, now: Date = Date()) -> [String]? {
        guard let at = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date else { return nil }
        let left = (try? Data(contentsOf: url)).flatMap { try? JSONDecoder().decode([String].self, from: $0) } ?? []
        try? FileManager.default.removeItem(at: url)
        return now.timeIntervalSince(at) <= fresh ? left : nil
    }
}

// Margin's end as it's asked for, which takes a while with windows to give back: once, whatever asks again, and whether
// Margin starts again after it. (AppDelegate.swift ends it and starts it.)
struct Ending {
    private(set) var on = false
    private var wanted: [String]? // asked for meanwhile (nil: it wasn't), the links with it
    let note: URL

    init(note: URL = ReopenNote.defaultURL) { self.note = note }

    // Asked to quit. True: the first time, it ends now. `update`: another build takes its place, and opens the window this one
    // has open (`window`).
    mutating func asked(update: Bool, window: Bool) -> Bool {
        guard on else {
            on = true
            if update, window { ReopenNote.leave(url: note) }
            return true
        }
        // (A logout, the Dock's Quit: it stays gone, whatever was asked for before that.)
        if wanted != nil, !update { wanted = nil; _ = ReopenNote.take(url: note) }
        return false
    }

    // Its Dock icon clicked, a link in another app: this one can't open anything any more. Left for the one after it.
    mutating func wants(_ links: [String] = []) {
        let all = (wanted ?? []) + links
        wanted = all
        ReopenNote.leave(links: all, url: note)
    }

    // It's over: whether it starts Margin again. Not when what asked it to quit starts the next one itself (`told`: an
    // installer, a newer Margin). The note is written once more: a quit can take longer than one stays fresh.
    func startsAgain(told: Bool) -> Bool {
        guard let wanted, !told else { return false }
        ReopenNote.leave(links: wanted, url: note)
        return true
    }
}
