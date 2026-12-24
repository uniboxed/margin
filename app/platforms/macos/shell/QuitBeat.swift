// Margin's quit beat: while a quit is under way (Margin's own, or the SIGTERM scripts/app-swap.sh sends when it
// installs a new build), a file in Application Support/Margin (`quitting`) is written again every `every` seconds, and
// removed once the quit is done. The installer waits for a quit only 5 s by itself; past that, it goes on waiting while
// this beat is fresh (30 s at most), so a quit still handing many apps back isn't killed partway (17 apps took over
// 5 s, the real Mac 2026-12-18 04:12:07: killed). The beat is the main run loop's: a quit stuck on the main thread
// stops it, and the installer's 30 s cap covers one stuck elsewhere. decisions/2026-12-18-install-waits-for-quit.md.

import Foundation

@MainActor
final class QuitBeat {
    nonisolated static let every: TimeInterval = 0.5
    nonisolated static let fileName = "quitting"

    nonisolated static var defaultURL: URL {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Library/Application Support")
        return support.appendingPathComponent("Margin", isDirectory: true).appendingPathComponent(fileName)
    }

    let url: URL
    private var timer: Timer?

    init(url: URL) { self.url = url }

    // Started at once (its first beat written), beating until `stop`.
    static func start(url: URL = defaultURL) -> QuitBeat {
        let beat = QuitBeat(url: url)
        beat.beat()
        let timer = Timer(timeInterval: every, repeats: true) { [weak beat] _ in
            MainActor.assumeIsolated { beat?.beat() }
        }
        // (In every mode: a quit prompt or a tracking loop must not stop the beat.)
        RunLoop.main.add(timer, forMode: .common)
        beat.timer = timer
        return beat
    }

    // Whether some Margin's quit is under way: its last beat not older than the installer lets it be (MARGIN_QUIT_FRESH).
    nonisolated static func isFresh(url: URL = defaultURL, now: Date = Date(), within: TimeInterval = 2) -> Bool {
        guard let at = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date else { return false }
        return now.timeIntervalSince(at) <= within
    }

    func beat() {
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? Data("\(ProcessInfo.processInfo.processIdentifier) \(Date().timeIntervalSince1970)\n".utf8).write(to: url, options: .atomic)
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        try? FileManager.default.removeItem(at: url)
    }
}
