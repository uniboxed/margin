// Margin's own updates on the Mac (decisions/2026-12-31-margin-updates-itself.md). The rules are the core's (margin-core
// updates/: which version may come next, when to look, what's said once), through `Updates`; what looks, downloads and
// puts a version in place is an `UpdateEngine` (SparkleEngine.swift); what Margin shows of it is ShellUpdates.swift's.
//
// A new version comes in while Margin is used and waits beside it. It's put in its place once Margin has quit, by a tool
// that waits for that, whether the person pressed Restart to Update or only quit. Margin never quits for it by itself.

import AppKit
import MarginCore

// What an engine has to say, about what it was last told to do.
enum UpdateWord: Equatable {
    case found(String, password: Bool)
    case nothing, needsNewerMac
    case store(String?) // the extension the Chrome Web Store has, as a feed says it that was just read
    case progress(Int), unpacking
    case staged(String) // it waits for Margin to quit, and it's from who made this one
    case failed(String) // why, by the core's name for it (updates/mod.rs `Why`)

    var event: JSONObject {
        switch self {
        case .found(let version, let password): ["is": "found", "version": version, "password": password]
        case .nothing: ["is": "nothing"]
        case .needsNewerMac: ["is": "tooNew"]
        case .store(let version): ["is": "store", "version": version ?? ""]
        case .progress(let part): ["is": "progress", "part": part]
        case .unpacking: ["is": "unpacking"]
        case .staged(let version): ["is": "staged", "version": version]
        case .failed(let why): ["is": "failed", "why": why]
        }
    }
}

protocol UpdateEngine: AnyObject {
    var says: (UpdateWord) -> Void { get set }
    var nightlies: Bool { get set }
    func look()
    func download()
    func stop() // the look or the download under way
    func drop() // what waits for the quit
    func restart() // Margin quit, the new one put in place and started
    var takenForGone: Bool { get } // it's put in place now, this Margin thought not to be running (UpdateSwap.swift)
}

final class Updates {
    // Why this copy can't be replaced, as the core counts it.
    enum Fixed: UInt8 { case no = 0, own = 1, place = 2 }

    struct Options {
        var version = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""
        var fixed = Fixed.no
        var kept: () -> String? = { UserDefaults.standard.string(forKey: Updates.key) }
        var keep: (String) -> Void = { UserDefaults.standard.set($0, forKey: Updates.key) }
        var now: () -> Double = { Date().timeIntervalSince1970 * 1000 }
        var tick: TimeInterval = 30
        // How long a quit asked for a restart may take before it's taken as called off.
        var quitMost: TimeInterval = 60
    }
    static let key = "MarginUpdates"

    // What Settings draws (the core's `view`).
    private(set) var view: JSONObject = [:]
    var state: String { view["state"] as? String ?? "own" }
    var next: String? { view["next"] as? String }
    var isReady: Bool { state == "ready" }
    // The Chrome Web Store has an extension that works with this Margin.
    var store: Bool { view["store"] as? Bool == true }
    var storeVersion: String? { view["storeVersion"] as? String } // the one it has, whichever that is
    // The person pressed Restart to Update, and Margin is quitting for it.
    var restarting: Bool { state == "restarting" }
    var takenForGone: Bool { engine?.takenForGone == true }

    var onChange: () -> Void = {}
    var onSay: (_ kind: String, _ version: String) -> Void = { _, _ in }
    var onUpdated: () -> Void = {} // this version's first start

    private let options: Options
    private let core: OpaquePointer?
    private let engine: UpdateEngine?
    private var kept: String?
    private var timer: Timer?
    private var woke: NSObjectProtocol?
    private var restartOver: DispatchWorkItem?

    init(options: Options = Options(), engine: UpdateEngine?) {
        self.options = options
        self.engine = engine
        let before = options.kept()
        kept = before
        // (Nothing to do it with: as a copy of one's own.)
        let fixed = engine == nil && options.fixed == .no ? Fixed.own : options.fixed
        core = KeysCore.bytes(options.version) { v, n in KeysCore.bytes(before ?? "{}") { k, m in margin_updates_new(v, n, fixed.rawValue, k, m) } }
        engine?.says = { [weak self] word in self?.happened(word.event) }
        if core == nil { view = ["version": options.version, "state": "own"] } else { happened([:]) }
    }

    deinit { margin_updates_free(core) }

    // Margin's shell has started: this start's own look comes a little later.
    func start() {
        guard core != nil, timer == nil else { return }
        let timer = Timer(timeInterval: options.tick, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.happened(["is": "tick"]) }
        }
        timer.tolerance = options.tick / 3 // (with whatever else wakes the Mac then)
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
        woke = NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.happened(["is": "woke"]) }
        }
        happened(["is": "started"])
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        if let woke { NSWorkspace.shared.notificationCenter.removeObserver(woke) }
        woke = nil
    }

    // ---- the person's ----

    func look() { happened(["is": "asked"]) }
    func fetch() { happened(["is": "fetch"]) }
    func restart() { happened(["is": "restart"]) }
    func hide() { happened(["is": "hide"]) }
    func setChannel(_ name: String) { happened(["is": "channel", "channel": name]) }
    func setByItself(_ on: Bool) { happened(["is": "byItself", "on": on]) }

    // ---- the browsers' ----

    // Margin's extension in a browser, and the oldest Margin it works with (nil: this one will do); `newer`: its link is a
    // newer version than this Margin's, so it couldn't say. Browsers update it by their own clock, so it can be ahead.
    func met(_ browser: String, needs: String? = nil, newer: Bool = false) {
        var event: JSONObject = ["is": "met", "browser": browser, "newer": newer]
        if let needs { event["needs"] = needs }
        happened(event)
    }

    // ---- the core's ----

    private func happened(_ event: JSONObject) {
        guard let core else { return }
        let said = KeysCore.bytes(KeysCore.json(event)) { p, n in KeysCore.answer { margin_updates_happened(core, p, n, options.now(), $0) } } as? JSONObject
        guard let said, let now = said["view"] as? JSONObject else { return }
        if let kept = said["kept"].map(KeysCore.json), kept != self.kept {
            self.kept = kept
            options.keep(kept)
        }
        let before = view
        view = now
        engine?.nightlies = view["channel"] as? String == "nightly"
        if before["state"] as? String != state, !before.isEmpty {
            Diagnostics.note("updates: \(state)\(next.map { " \($0)" } ?? "")\((view["why"] as? String).map { " (\($0))" } ?? "")")
        }
        for each in said["do"] as? [String] ?? [] { does(each) }
        if (before as NSDictionary) != (view as NSDictionary) { onChange() }
    }

    private func does(_ what: String) {
        switch what {
        case "look": engine?.look()
        case "download": engine?.download()
        case "stop": engine?.stop()
        case "drop": engine?.drop()
        case "say": if let next { onSay("update-ready", next) }
        case "sayThere": if let next { onSay("update-there", next) }
        case "updated": onUpdated()
        case "restart":
            engine?.restart()
            // (The quit held up for good, by something Margin can't see: it can be asked for again.)
            let over = DispatchWorkItem { [weak self] in MainActor.assumeIsolated { self?.happened(["is": "stayed"]) } }
            restartOver?.cancel()
            restartOver = over
            DispatchQueue.main.asyncAfter(deadline: .now() + options.quitMost, execute: over)
        default: Diagnostics.warn("updates: nothing does \(what)")
        }
    }
}
