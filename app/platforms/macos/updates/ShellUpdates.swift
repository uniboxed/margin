// Margin's own updates in the shell: what Settings and the notices show of them (`view`), what their buttons do
// (`perform`), and what has to be looked after once a new version is there. The rules are the core's (Updates.swift),
// the words the page's (app/shared/ui/updates.ts, extension/shared/notices.ts).
//
// A notice comes up only where the person sees it and is there to see it: in the normal window in front, drawn, on the
// Desktop shown, with somebody at the Mac in the last minute. It waits for that for as long as it takes, and takes
// neither the keys nor a Desktop.

import AppKit
import CoreServices
import ServiceManagement

final class ShellUpdates {
    struct Options {
        var place = UpdatePlace.canBeReplaced()
        var password: () -> Bool = { UpdatePlace.takesPassword() }
        var defaults = UserDefaults.standard
        var here: () -> Bool = { ShellUpdates.somebodyHere }
        var every: TimeInterval = 3
        var move: () throws -> URL = { try UpdatePlace.move() }
        var heals = !PrivateCalls.inTests
    }
    // (Any event at all: kCGAnyInputEventType, which Swift has no name for.)
    static let anyInput = CGEventType(rawValue: ~0) ?? .mouseMoved
    static var somebodyHere: Bool { CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: anyInput) < 60 }
    static let placeSaid = "MarginUpdatePlaceSaid"

    let updates: Updates
    // A page: in a tab of the window used last, else in the browser that links open in.
    lazy var opens: (URL) -> Void = { [weak self] url in
        if self?.shell?.marginWindows?.lastNormal?.ask("newTab", ["url": url.absoluteString])?["ok"] as? Bool != true { OpensOver.open(url) }
    }
    // Quits this Margin and starts the one moved to Applications (the app delegate's).
    var startsMoved: ((URL) -> Void)?

    private weak var shell: Shell?
    private let options: Options
    private var moved: String?
    private var moving = false
    private var drawn: JSONObject = [:]
    private var waiting: [(kind: String, version: String)] = []
    private var timer: Timer?
    private var first = false // this start is the one after an update

    // What this copy of Margin can do about a newer one: nothing if it wasn't given out by Margin (no feed or no key in
    // its Info.plist: one built on this Mac), and nothing where it can't be replaced.
    static func fixed(_ info: [String: Any]? = Bundle.main.infoDictionary, place: Bool) -> Updates.Fixed {
        guard info?["SUFeedURL"] is String, info?["SUPublicEDKey"] is String else { return .own }
        return place ? .no : .place
    }

    static func forApp(_ shell: Shell) -> ShellUpdates {
        let options = Options()
        var its = Updates.Options()
        its.fixed = fixed(place: options.place)
        var engine: UpdateEngine?
        #if canImport(Sparkle)
        if its.fixed == .no { engine = SparkleEngine() }
        #endif
        return ShellUpdates(shell, Updates(options: its, engine: engine), options)
    }

    init(_ shell: Shell?, _ updates: Updates, _ options: Options = Options()) {
        (self.shell, self.updates, self.options) = (shell, updates, options)
        drawn = view
        updates.onChange = { [weak self] in self?.changed() }
        updates.onSay = { [weak self] kind, version in self?.say(kind, version) }
        updates.onUpdated = { [weak self] in self?.updated() }
    }

    func start() {
        updates.start()
        shell?.extensionTurn.storeHas(updates.storeVersion) // (as the feed said last)
        let version = updates.view["version"] as? String ?? ""
        if options.heals { UpdateCare.look(after: Bundle.main.bundleURL, version: version, updated: first) }
        // (Said once for each version: Settings has it from then on.)
        if updates.state == "place", options.defaults.string(forKey: Self.placeSaid) != version { say("update-place", version) }
    }

    func stop() {
        updates.stop()
        timer?.invalidate()
        timer = nil
    }

    // What the page draws: the core's, and what only this Mac knows. (A download's part in tens: that's what's shown, and
    // every window's page is told of each change.)
    var view: JSONObject {
        var out = updates.view
        if let part = out["part"] as? Int { out["part"] = part / 10 * 10 }
        if updates.state == "there", options.password() { out["password"] = true }
        if let moved { out["moved"] = moved }
        return out
    }

    private func changed() {
        let now = view
        guard (now as NSDictionary) != (drawn as NSDictionary) else { return }
        let store = drawn["store"] as? Bool
        drawn = now
        shell?.hostedSettings?.updatesChanged()
        shell?.extensionTurn.storeHas(updates.storeVersion)
        if store != now["store"] as? Bool { shell?.hostedSettings?.readBrowserSetup() } // (the steps for Chrome, Edge and Brave)
    }

    // ---- the buttons ----

    func perform(_ what: String) {
        switch what {
        case "look": updates.look()
        case "fetch": updates.fetch()
        case "restart": restart()
        case "restartNow": restartNow()
        case "hide": updates.hide()
        case "notes": open(Self.notes(updates.next ?? ""))
        case "news": open(Self.notes(updates.view["version"] as? String ?? ""))
        case "move": move()
        case "page": open(Self.page(updates.view))
        default: Diagnostics.warn("updates: no button does \(what)")
        }
    }

    // A private window's pages are nowhere but in it: asked first, in a normal window (a private one is told nothing).
    func restart() {
        guard updates.isReady else { return }
        guard let windows = shell?.marginWindows, windows.controllers.contains(where: { $0.isPrivate && !$0.closeHeld }) else { return restartNow() }
        windows.tellsInNormal(note("update-private", updates.next ?? ""))
    }

    private func restartNow() {
        guard updates.isReady else { return }
        waiting = []
        updates.restart()
    }

    private func move() {
        guard updates.state == "place", !moving else { return }
        (moving, moved) = (true, nil)
        changed()
        let move = options.move
        Task { [weak self] in
            let result = await Task.detached(priority: .userInitiated) { Result { try move() } }.value
            guard let self else { return }
            moving = false
            switch result {
            case .success(let there):
                Diagnostics.note("Margin was moved to \(there.deletingLastPathComponent().path): that one starts")
                // (macOS knows the helper by where the app was: it's added again from there.)
                if options.defaults.bool(forKey: "MarginHelperAdded") { options.defaults.removeObject(forKey: "MarginHelperAdded") }
                // (From the run loop, not from this task: a quit waits in it, and nothing else of the main queue would run.)
                RunLoop.main.perform { MainActor.assumeIsolated { self.startsMoved?(there) } }
            case .failure(let error):
                if case UpdatePlace.MoveFailure.taken = error { moved = "taken" } else { moved = "failed" }
                Diagnostics.warn("Margin couldn't be moved to Applications: \(error)")
                changed()
            }
        }
    }

    private static let releases = "https://github.com/uniboxed/margin/releases"
    // A version to get by hand: the releases' page.
    static func page(_ view: JSONObject) -> URL? { URL(string: view["channel"] as? String == "nightly" ? "\(releases)/tag/nightly" : "\(releases)/latest") }
    // What's new in a version: its place on the website's page of them (at its top, if it isn't there yet). A nightly's
    // is only with the nightly itself.
    static func notes(_ version: String) -> URL? {
        version.split(separator: ".").count > 3 ? URL(string: "\(releases)/tag/nightly")
            : URL(string: "https://margin.style/changelog/#v\(version.replacingOccurrences(of: ".", with: "-"))")
    }
    private func open(_ url: URL?) {
        guard let url else { return }
        opens(url)
    }

    // ---- the notices ----

    private func note(_ kind: String, _ version: String) -> String {
        KeysCore.json(["type": "hostNote", "kind": kind, "version": version])
    }

    private func say(_ kind: String, _ version: String) {
        waiting.removeAll { $0.kind.hasPrefix("update-") && kind.hasPrefix("update-") }
        waiting.append((kind, version))
        guard timer == nil else { return }
        let timer = Timer(timeInterval: options.every, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.says() } }
        timer.tolerance = options.every / 3
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    // Whether what's to be said is still so.
    private func stands(_ kind: String, _ version: String) -> Bool {
        switch kind {
        case "update-ready": updates.isReady && updates.next == version
        case "update-there": updates.state == "there" && updates.next == version
        case "update-place": updates.state == "place"
        default: true
        }
    }

    func says() {
        waiting.removeAll { !stands($0.kind, $0.version) }
        guard let next = waiting.first else { timer?.invalidate(); timer = nil; return }
        guard options.here(), let window = shell?.windowForNotice else { return }
        waiting.removeFirst()
        if next.kind == "update-place" { options.defaults.set(next.version, forKey: Self.placeSaid) }
        window.push(note(next.kind, next.version))
    }

    // ---- a new version's first start ----

    private func updated() {
        let from = updates.view["from"] as? String, version = updates.view["version"] as? String ?? ""
        Diagnostics.note(from.map { "updates: Margin \(version), \($0) before" } ?? "updates: Margin \(version)'s first start here")
        if from != nil { say("updated", version) }
        first = from != nil
    }
}

extension Shell {
    // The window Margin says something in by itself: the normal one in front, drawn, on the Desktop shown (nil: none now).
    var windowForNotice: MarginWindowController? {
        guard !startQuietly, let windows = marginWindows, !windows.holdsMenu(), let window = windows.front,
              !window.isPrivate, !window.closeHeld, window.isShownAndDrawn, window.onCurrentSpace() else { return nil }
        return window
    }
}

// What a new version in the old one's place leaves wrong, put right by it, off the main thread:
//
// - margin-helper goes on running from the file that's gone, so it's started again. And macOS can lose it altogether: it
//   notes where an app that asks about its login items runs from, so one that's moved aside while it runs, with the new
//   one put in its place and the old one deleted (as an installer does), leaves the helper with a place that's gone:
//   "Could not find and/or execute program specified by service", tried every 10 s for days (2026-12-31). Then it's added
//   again. Looked at in every start, and once more when an installer is done: one question to launchd each.
// - Safari finds Margin's extension by macOS's list. One that's listed right is never registered again, which can take it
//   from Safari for a moment.
enum UpdateCare {
    nonisolated enum Helper: Equatable { case none, runs, still, lost }
    // (margin-helper's label is Margin's own id and this; a stand-in's helper goes by the stand-in's.)
    nonisolated static var helper: String { "\(Bundle.main.bundleIdentifier ?? "com.unibox.margin").helper" }

    // From what `launchctl print` says of it (nil: it knows none).
    nonisolated static func helperState(_ said: String?) -> Helper {
        guard let said else { return .none }
        let lines = said.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }
        if lines.contains("state = running") { return .runs }
        return lines.contains { $0.hasPrefix("last exit code = 78") } ? .lost : .still
    }

    // `updated`: this version's first start here.
    nonisolated static func look(after app: URL, version: String, updated: Bool) {
        DispatchQueue.global(qos: .utility).async {
            keepsHelper(updated: updated)
            if updated { keepsExtension(app, version: version) }
        }
        DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 60) { keepsHelper(updated: false) }
    }

    nonisolated static func keepsHelper(updated: Bool) {
        let service = "gui/\(getuid())/\(helper)", state = { helperState(run("/bin/launchctl", ["print", service])) }
        var now = state()
        if now == .runs || now == .still, updated {
            _ = run("/bin/launchctl", ["kickstart", "-k", service])
            Thread.sleep(forTimeInterval: 2)
            now = state()
            if now == .still { now = .lost } // (it never ends by itself)
        }
        if now == .lost { again(service) } else if updated, now == .runs { note("margin-helper started again, the new one") }
    }

    nonisolated private static func keepsExtension(_ app: URL, version: String) {
        // (macOS lists a new app's extension by itself, a few seconds after it's there.)
        Thread.sleep(forTimeInterval: 8)
        let listed = { isListed(run("/usr/bin/pluginkit", ["-m", "-v", "-i", marginExtensionIdentifier]) ?? "", app: app, version: version) }
        guard !listed() else { return }
        LSRegisterURL(app as CFURL, true)
        _ = run("/usr/bin/pluginkit", ["-a", app.appendingPathComponent("Contents/PlugIns/Margin Extension.appex").path])
        note("macOS didn't list Safari's extension of this version: registered again, \(listed() ? "listed" : "still not listed")")
    }

    // Never one the person turned off (macOS waits for their word then). macOS may know nothing of it any more while launchd
    // goes on trying the place that's gone (seen 2026-12-31, tried for more than a day): there's nothing to take back then, but
    // launchd's own is ended first.
    nonisolated static func mayAddAgain(_ status: SMAppService.Status) -> Bool { status != .requiresApproval }
    nonisolated private static func again(_ service: String) {
        let agent = SMAppService.agent(plistName: "\(helper).plist"), status = agent.status
        guard mayAddAgain(status) else { return }
        Task {
            do {
                if status == .enabled { try await agent.unregister() } else {
                    _ = run("/bin/launchctl", ["bootout", service])
                    for _ in 0..<20 where run("/bin/launchctl", ["print", service]) != nil { try await Task.sleep(for: .milliseconds(100)) }
                }
                try agent.register()
                note("macOS had lost margin-helper: added again")
            } catch { note("macOS had lost margin-helper, and it couldn't be added again: \(error.localizedDescription)") }
        }
    }

    // A line of pluginkit's: "+    com.unibox.margin.Extension(0.2.0)	<uuid>	<date>	/Applications/Margin.app/Contents/PlugIns/….appex".
    nonisolated static func isListed(_ lines: String, app: URL, version: String) -> Bool {
        lines.split(separator: "\n").contains { $0.contains("(\(version))") && $0.contains("\t\(app.standardizedFileURL.path)/") }
    }

    nonisolated private static func note(_ text: String) { Task { @MainActor in Diagnostics.note("updates: \(text)") } }

    // What it wrote; nil: it failed.
    nonisolated private static func run(_ path: String, _ arguments: [String]) -> String? {
        let task = Process(), out = Pipe()
        task.executableURL = URL(fileURLWithPath: path)
        task.arguments = arguments
        (task.standardOutput, task.standardError) = (out, FileHandle.nullDevice)
        guard (try? task.run()) != nil else { return nil }
        let said = out.fileHandleForReading.readDataToEndOfFile()
        task.waitUntilExit()
        return task.terminationStatus == 0 ? String(decoding: said, as: UTF8.self) : nil
    }
}
