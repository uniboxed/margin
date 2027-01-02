// Margin's window back after an update: a Margin quitting because another build took its place (BundleWatch, or the
// SIGTERM scripts/app-swap.sh sends) with its own window open leaves a note in Application Support/Margin (`reopen`).
// The build that starts next, in the background (the installer's `--background`, or the extension handler's link start),
// takes a fresh note (`fresh` seconds old at most) as having been opened by the person: its window opened, as it was.
// Without it the new build ran with no window, and once Safari was gone it quit itself a minute later: Margin gone
// from under the person (the real Mac 2026-12-18 23:30:10–23:32:16). decisions/2026-12-18-install-reopens-margin.md.
//
// The same note is left when Margin is asked for while it's still ending (its Dock icon clicked, a link in another app:
// `Ending`), with the links' addresses in it: the one started after it opens its window and them.
//
// In a note for another build are the spaces its windows were on too, so each of them is back (MarginWindows `reopen`).

import Foundation

enum ReopenNote {
    nonisolated static let fileName = "reopen"
    nonisolated static let fresh: TimeInterval = 120

    nonisolated static var defaultURL: URL {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Library/Application Support")
        return support.appendingPathComponent("Margin", isDirectory: true).appendingPathComponent(fileName)
    }

    // What's in it: every address to open, and the space of each window there was, the one used last at the end.
    nonisolated struct Left: Codable, Equatable {
        var links: [String] = []
        var spaces: [String] = []
    }

    // Left as a quit for an update begins, Margin's window open; or as something is asked of a Margin on its way out.
    nonisolated static func leave(_ left: Left = Left(), url: URL = defaultURL) {
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        // (Its owner's alone to read: addresses.)
        FileManager.default.createFile(atPath: url.path, contents: left == Left() ? Data() : try? JSONEncoder().encode(left), attributes: [.posixPermissions: 0o600])
    }

    // Read once at a start (removed, fresh or not): what was left with it; nil: nothing was left for this start. (An older
    // Margin's has nothing in it, or the addresses alone.)
    nonisolated static func take(url: URL = defaultURL, now: Date = Date()) -> Left? {
        guard let at = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date else { return nil }
        let data = (try? Data(contentsOf: url)) ?? Data(), read = JSONDecoder()
        let left = (try? read.decode(Left.self, from: data)) ?? Left(links: (try? read.decode([String].self, from: data)) ?? [])
        try? FileManager.default.removeItem(at: url)
        return now.timeIntervalSince(at) <= fresh ? left : nil
    }
}

// Margin's end as it's asked for, which takes a while with windows to give back: once, whatever asks again, and whether
// Margin starts again after it. (AppDelegate.swift ends it and starts it.)
struct Ending {
    private(set) var on = false
    private var wanted: [String]? // asked for meanwhile (nil: it wasn't), the links with it
    private var back: [String]? // the spaces its windows are on, for the build that takes its place (nil: not left for one)
    let note: URL

    init(note: URL = ReopenNote.defaultURL) { self.note = note }

    // Asked to quit. True: the first time, it ends now. `update`: another build takes its place, and opens the window this one
    // has open (`window`: `spaces`, each one's).
    mutating func asked(update: Bool, window: Bool, spaces: [String] = []) -> Bool {
        guard on else {
            on = true
            if update, window { back = spaces; leaves() }
            return true
        }
        // (A logout, the Dock's Quit: it stays gone, whatever was asked for before that.)
        if wanted != nil, !update { (wanted, back) = (nil, nil); _ = ReopenNote.take(url: note) }
        return false
    }
    private func leaves() { ReopenNote.leave(ReopenNote.Left(links: wanted ?? [], spaces: back ?? []), url: note) }

    // Its Dock icon clicked, a link in another app: this one can't open anything any more. Left for the one after it.
    mutating func wants(_ links: [String] = []) {
        wanted = (wanted ?? []) + links
        leaves()
    }

    // It's over: whether it starts Margin again. Not when what asked it to quit starts the next one itself (`told`: an
    // installer, a newer Margin, its own updater). `itself`: it has one to start whatever was asked for: a build put in its
    // place with nothing to start it, the one it moved to Applications. The note is written once more: a quit can take longer
    // than one stays fresh.
    func startsAgain(told: Bool, itself: Bool = false) -> Bool {
        if wanted != nil || back != nil { leaves() }
        return !told && (wanted != nil || itself)
    }
}
