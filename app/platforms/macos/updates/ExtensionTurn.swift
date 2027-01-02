// The browsers' own updates of Margin's extension (docs/UPDATES.md "The extension's turn"). A browser brings an approved
// version by itself and puts it in place once the extension is idle, which one linked to Margin never is. The extension
// says that one waits (extension/background/upgrade.ts); here is the moment for it: nobody is at the Mac. Its link is
// gone for a second then, and Margin's windows find each other again as after any start of it (core session/relearn.rs).
//
// And as Margin meets one that isn't of its own version, the browser is asked to look in its store now: right after an
// update of Margin's is when the extension's is due, and by itself the browser looks every few hours.

import AppKit

final class ExtensionTurn {
    typealias Ask = (_ request: String) async -> Any?

    struct Options {
        var version = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""
        // Nothing typed or moved for so long, with nothing playing (the extension knows that), is nobody there.
        var stillMost: TimeInterval = 600
        var still: () -> TimeInterval = { CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: ShellUpdates.anyInput) }
        var unseen: () -> Bool = { false } // the screen locked or dark
        var now: () -> TimeInterval = { ProcessInfo.processInfo.systemUptime }
        var tick: TimeInterval = 30
        var findAgain: TimeInterval = 5 * 3600 // a browser asked sooner answers that it was asked too often
    }

    private struct Waiting { let version: String, ask: Ask }
    private let options: Options
    private var waiting: [String: Waiting] = [:] // by its link's key
    private var found: [String: TimeInterval] = [:] // when each one's browser was last asked to look
    private var timer: Timer?
    private var awaySince: TimeInterval?, looked: TimeInterval?

    init(options: Options = Options()) { self.options = options }

    // A browser's extension linked, of this version. (`ownFolder`: the copy Margin itself puts there, no store's.)
    func linked(_ key: String, ext: String?, ownFolder: Bool, ask: @escaping Ask) {
        waiting[key] = nil
        guard !ownFolder, let ext, ext != options.version, !ext.hasPrefix(options.version + ".") else { return }
        let now = options.now()
        if let last = found[key], now - last < options.findAgain { return }
        found[key] = now
        Task { _ = await ask("hostFindUpdate") }
    }

    func down(_ key: String) { waiting[key] = nil }

    // It says that `version` waits in its browser.
    func waits(_ key: String, _ version: String, ask: @escaping Ask) {
        if waiting[key]?.version != version { Diagnostics.note("updates: \(key) has its extension's \(version) waiting: taken in once nobody is here") }
        waiting[key] = Waiting(version: version, ask: ask)
        guard timer == nil else { return }
        let timer = Timer(timeInterval: options.tick, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { guard let self else { return }; Task { await self.look() } }
        }
        timer.tolerance = options.tick / 3
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        waiting = [:]
    }

    // Away at two looks in a row. (After a sleep the first one comes with the person, in front of a screen still locked.)
    func look() async {
        guard !waiting.isEmpty else { return stop() }
        let now = options.now(), slept = looked.map { now - $0 > options.tick * 3 } ?? false
        looked = now
        guard options.unseen() || options.still() > options.stillMost else { awaySince = nil; return }
        guard let since = awaySince, !slept, now - since >= options.tick * 0.9 else { if awaySince == nil || slept { awaySince = now }; return }
        for (key, one) in waiting {
            guard await one.ask("hostTakeUpdate") as? Bool == true, waiting[key]?.version == one.version else { continue }
            waiting[key] = nil
            Diagnostics.note("updates: \(key) takes in its extension's \(one.version)")
        }
    }
}
