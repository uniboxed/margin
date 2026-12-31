// Where this copy of Margin is, and whether it can be replaced there. Opened from a disk image, or where a download was
// unpacked (macOS runs that one from a hidden read-only copy of it until it's moved), nothing can take its place, so
// Margin offers to move itself to Applications: a copy put there, the one here left alone, and that one started.

import AppKit

enum UpdatePlace {
    enum MoveFailure: Error { case taken, failed(String) }

    nonisolated static func canBeReplaced(_ app: URL = Bundle.main.bundleURL) -> Bool {
        if app.path.contains("/AppTranslocation/") { return false }
        return (try? app.resourceValues(forKeys: [.volumeIsReadOnlyKey]))?.volumeIsReadOnly != true
    }

    // Whether macOS will ask for an administrator's password to put another in its place.
    nonisolated static func takesPassword(_ app: URL = Bundle.main.bundleURL) -> Bool {
        let files = FileManager.default
        return !files.isWritableFile(atPath: app.path) || !files.isWritableFile(atPath: app.deletingLastPathComponent().path)
    }

    // The Applications folder this person can write to: everybody's, else their own.
    nonisolated static func applications() -> URL {
        let all = URL(fileURLWithPath: "/Applications", isDirectory: true)
        if FileManager.default.isWritableFile(atPath: all.path) { return all }
        return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Applications", isDirectory: true)
    }

    // A copy of `app` in `folder`. One there already goes to the Trash first, unless it's running or is no Margin.
    nonisolated static func move(_ app: URL = Bundle.main.bundleURL, to folder: URL = applications(), running: (URL) -> Bool = isRunning) throws -> URL {
        let files = FileManager.default
        let there = folder.appendingPathComponent(app.lastPathComponent, isDirectory: true)
        let coming = folder.appendingPathComponent(".\(app.deletingPathExtension().lastPathComponent)-\(UUID().uuidString).app", isDirectory: true)
        defer { try? files.removeItem(at: coming) }
        do {
            try files.createDirectory(at: folder, withIntermediateDirectories: true)
            if files.fileExists(atPath: there.path) {
                guard let its = identifier(there), its == identifier(app), !running(there) else { throw MoveFailure.taken }
            }
            // (Whole before it has its name: a copy that breaks off never stands there as Margin.)
            try files.copyItem(at: app, to: coming)
            // (The person said where it goes, as dragging it there does: macOS then runs it from where it is.)
            unquarantine(coming)
            if files.fileExists(atPath: there.path) { try files.trashItem(at: there, resultingItemURL: nil) }
            try files.moveItem(at: coming, to: there)
            return there
        } catch let failure as MoveFailure { throw failure } catch { throw MoveFailure.failed(error.localizedDescription) }
    }

    // (From the file: a Bundle is remembered by its path, and would answer for what was there before.)
    nonisolated private static func identifier(_ app: URL) -> String? {
        NSDictionary(contentsOf: app.appendingPathComponent("Contents/Info.plist"))?["CFBundleIdentifier"] as? String
    }

    nonisolated static func isRunning(_ app: URL) -> Bool {
        NSWorkspace.shared.runningApplications.contains { $0.bundleURL?.standardizedFileURL.path == app.standardizedFileURL.path }
    }

    // macOS checked this copy when the person opened it; without this the new one would be asked about once more, and run
    // from a hidden place again.
    nonisolated private static func unquarantine(_ app: URL) {
        let inside = FileManager.default.enumerator(at: app, includingPropertiesForKeys: nil)
        for url in [app] + (inside?.compactMap { $0 as? URL } ?? []) { removexattr(url.path, "com.apple.quarantine", XATTR_NOFOLLOW) }
    }
}
