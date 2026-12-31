// The moment between Margin's end and the new version in its place. The old one is still there then, and a browser's copy
// that lost its link, margin-helper or the person may start it: it would run on from files that are gone a moment later.
// So a Margin that quits with a new version waiting leaves a note (`swapping`, beside the reopen note), and one of the
// same version that starts while the updater is still at work waits for it, before anything of it has started, and gives
// its place to the new one. With no updater at work the note means nothing: that start goes on as any other.

import Foundation

enum UpdateSwap {
    nonisolated static let fresh: TimeInterval = 60
    nonisolated static let most: TimeInterval = 20

    nonisolated static var note: URL { ReopenNote.defaultURL.deletingLastPathComponent().appendingPathComponent("swapping") }

    nonisolated static func leave(version: String, at url: URL = note) {
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? Data(version.utf8).write(to: url, options: .atomic)
    }

    // Whether a start of `version` may be in that moment. The note goes once it can't be.
    nonisolated static func isDue(version: String, at url: URL = note, now: Date = Date()) -> Bool {
        guard let at = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date else { return false }
        let left = (try? Data(contentsOf: url)).map { String(decoding: $0, as: UTF8.self) }
        guard abs(now.timeIntervalSince(at)) <= fresh, left == version else {
            try? FileManager.default.removeItem(at: url)
            return false
        }
        return true
    }

    // True: another build is in this one's place now. `replaced`, `atWork`: asked every `step`.
    nonisolated static func waits(most: TimeInterval = most, step: TimeInterval = 0.05, replaced: () -> Bool, atWork: () -> Bool, sleep: (TimeInterval) -> Void = { Thread.sleep(forTimeInterval: $0) }) -> Bool {
        var waited: TimeInterval = 0
        while waited < most {
            if replaced() { return true }
            // (Done, or gone: whether it did it is looked at once more.)
            guard atWork() else { return replaced() }
            sleep(step)
            waited += step
        }
        return false
    }

    // Before AppKit, in Margin's `main`: nearly always one look at a file that isn't there.
    nonisolated static func standsBack(note: URL = note) {
        let bundle = Bundle.main
        guard let version = bundle.object(forInfoDictionaryKey: "CFBundleVersion") as? String, isDue(version: version, at: note), let id = bundle.bundleIdentifier else { return }
        let before = FileIdentity.of(bundle.executableURL)
        guard waits(replaced: { FileIdentity.of(bundle.executableURL).map { $0 != before } == true }, atWork: { updaterRuns(for: id) }) else { return }
        // (A new instance: this one would be handed its own start otherwise. What it was started with goes along.)
        let open = Process()
        open.executableURL = URL(fileURLWithPath: "/usr/bin/open")
        open.arguments = ["-n", bundle.bundlePath, "--args"] + CommandLine.arguments.dropFirst()
        try? open.run()
        open.waitUntilExit()
        exit(0)
    }

    // Sparkle's installer is started from inside the app it replaces. The two change places in one step, so from then on
    // the same program is in its folder in this app's caches, with the old version.
    nonisolated static func isUpdater(_ running: String, of app: String, bundle: String) -> Bool {
        running.hasSuffix("/Autoupdate") && (running.hasPrefix("\(app)/Contents/Frameworks/Sparkle.framework/") || running.contains("/\(bundle)/org.sparkle-project.Sparkle/"))
    }

    nonisolated static func updaterRuns(for bundle: String, at app: URL = Bundle.main.bundleURL) -> Bool {
        let room = proc_listallpids(nil, 0)
        guard room > 0 else { return false }
        var pids = [pid_t](repeating: 0, count: Int(room) + 64)
        let count = proc_listallpids(&pids, Int32(pids.count * MemoryLayout<pid_t>.size))
        var path = [CChar](repeating: 0, count: 4 * Int(MAXPATHLEN))
        // (The system names a program by its real path: /private/var, not /var.)
        let whole = realpath(app.path, nil).map { real in defer { free(real) }; return String(cString: real) } ?? app.path
        return pids.prefix(Int(max(0, count))).contains { pid in
            guard proc_pidpath(pid, &path, UInt32(path.count)) > 0 else { return false }
            return isUpdater(String(cString: path), of: whole, bundle: bundle)
        }
    }
}
