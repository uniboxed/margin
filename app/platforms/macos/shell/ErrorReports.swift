// Errors in Margin, told to the people who make it, if the person says so (Settings › Apps & Startup, or the question that
// comes up with the first one; nothing is sent before). Of each only its place in Margin's own code goes, how often it came,
// and which Margin and macOS it was in. Never the words of the log, a page, an app, a file's name or a time, and no number
// that tells one Mac from another (PRIVACY.md "Error reports"). Whatever isn't such a place doesn't fit `MarginError`, here
// and again at the server (cloud/errors).
//
// Until the person has answered they wait in the app's defaults, and "Don't Send" throws them away.

import Foundation

nonisolated struct MarginError: Hashable, Sendable {
    // A line that logs a warning; a card that said a page or an app couldn't be shown; a script of Margin's own pages; a crash, by
    // Margin's own part of it (from the front of the app's file: `atos` has the names).
    enum Kind: String, CaseIterable, Sendable {
        case warn, card, script, crash
        // A warning is often about nothing a person could see (one comes at most first starts): it goes along, and asks nothing.
        var isSeen: Bool { self != .warn }
    }
    let kind: Kind, at: [String], margin: String

    // (cloud/errors/src/entry.ts has the same ones: tests/error-reports.test.ts.)
    static let version = #"[0-9]{1,5}(\.[0-9]{1,5}){2,3}"#, system = #"[0-9]{2}(\.[0-9]{1,2}){1,2}"#
    static let places: [Kind: String] = [
        .warn: #"[A-Z][A-Za-z0-9+]{0,60}\.swift:[1-9][0-9]{0,5}"#,
        .card: #"start|ended|window|silent|none"#,
        .script: #"[a-z][a-z-]{0,40}\.js:[1-9][0-9]{0,6}:[1-9][0-9]{0,6}"#,
        .crash: #"Margin\+[1-9][0-9]{0,9}"#,
    ]
    static let most = 12 // of a crash's places

    init?(_ kind: Kind, _ at: [String], margin: String) {
        guard let place = Self.places[kind], !at.isEmpty, at.count <= (kind == .crash ? Self.most : 1), at.allSatisfy({ Self.fits($0, place) }),
              Self.fits(margin, Self.version) else { return nil }
        (self.kind, self.at, self.margin) = (kind, at, margin)
    }
    static func fits(_ text: String, _ pattern: String) -> Bool { text.range(of: #"\A(?:\#(pattern))\z"#, options: .regularExpression) != nil }
}

final class ErrorReports {
    enum Sent { case taken, refused, later }
    struct Options {
        var margin = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        var macos = ErrorReports.macos()
        var defaults = UserDefaults.standard
        var crashes = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/DiagnosticReports", isDirectory: true)
        var bundle = Bundle.main.bundleIdentifier ?? ""
        var first: TimeInterval = 60, every: TimeInterval = 4 * 3600, again: TimeInterval = 3
        var now: () -> Date = { Date() }
        var sends: (URL, Data) async -> Sent = { await ErrorReports.post($0, $1) }
    }
    static let answerKey = "MarginErrorReports" // (true, false, or not there: not answered yet)
    static let waitingKey = "MarginErrorsWaiting", askedKey = "MarginErrorsAsked", sinceKey = "MarginErrorsSince", crashesKey = "MarginCrashesRead"
    private static let most = 20, times = 999
    static let asksAfter: TimeInterval = 24 * 3600 // not on a new person's first day: the first steps have enough to say

    private let address: URL
    private let options: Options
    private(set) var waiting: [MarginError: Int] = [:]
    var answer: Bool? { options.defaults.object(forKey: Self.answerKey) as? Bool }
    var onAnswer: (() -> Void)? // (drawn again)
    var asks: () -> Bool = { false } // the question, where the person sees it (false: not now)
    private var timer: Timer?
    private var sending = false, saving = false, asking = false

    // Where they go: in the Info.plist of a Margin that was given out (scripts/updates.mts). One built on this Mac has none, and sends nothing.
    static func address(_ info: [String: Any]? = Bundle.main.infoDictionary) -> URL? {
        (info?["MarginErrors"] as? String).flatMap(URL.init(string:)).flatMap { $0.scheme == "https" && $0.host != nil ? $0 : nil }
    }

    init(_ address: URL, _ options: Options = Options()) {
        (self.address, self.options) = (address, options)
        for its in options.defaults.array(forKey: Self.waitingKey) as? [[String: Any]] ?? [] {
            guard let kind = (its["kind"] as? String).flatMap(MarginError.Kind.init(rawValue:)), let at = its["at"] as? [String], let margin = its["margin"] as? String,
                  let error = MarginError(kind, at, margin: margin), let times = its["times"] as? Int, times > 0, waiting.count < Self.most else { continue }
            waiting[error] = min(times, Self.times)
        }
    }

    func start() {
        Diagnostics.onWarn = { [weak self] file, line in self?.happened(.warn, "\(file.split(separator: "/").last ?? ""):\(line)") }
        if options.defaults.object(forKey: Self.sinceKey) == nil { options.defaults.set(options.now(), forKey: Self.sinceKey) }
        readCrashes()
        let timer = Timer(fire: Date(timeIntervalSinceNow: options.first), interval: options.every, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.checks() } }
        timer.tolerance = 30
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }
    func stop() {
        Diagnostics.onWarn = nil
        timer?.invalidate()
        timer = nil
    }

    // ---- what goes wrong ----

    func happened(_ kind: MarginError.Kind, _ at: String) { if let error = MarginError(kind, [at], margin: options.margin) { counts(error) } }
    // A card Margin shows in a page's or an app's place: only those that say something didn't work (margin-core session/failed.rs `why`).
    func card(_ why: String) { happened(.card, why.isEmpty ? "none" : why) }
    private func counts(_ error: MarginError) {
        guard answer != false else { return }
        if waiting[error] == nil, waiting.count >= Self.most {
            // (Full: one that's seen has a warning's place.)
            guard error.kind.isSeen, let other = waiting.keys.first(where: { !$0.kind.isSeen }) else { return }
            waiting[other] = nil
        }
        waiting[error] = min((waiting[error] ?? 0) + 1, Self.times)
        guard !saving else { return }
        saving = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.saves() }
    }
    private func saves() {
        saving = false
        if waiting.isEmpty { return options.defaults.removeObject(forKey: Self.waitingKey) }
        options.defaults.set(Self.list(waiting), forKey: Self.waitingKey)
    }
    private static func list(_ errors: [MarginError: Int]) -> [[String: Any]] {
        errors.map { ["kind": $0.key.kind.rawValue, "at": $0.key.at, "margin": $0.key.margin, "times": $0.value] as [String: Any] }
            .sorted { (($0["at"] as? [String])?.first ?? "") < (($1["at"] as? [String])?.first ?? "") }
    }

    // Margin's crashes since they were read last, from the reports macOS leaves in the person's own Library: as it starts, and
    // each time it looks whether there's something to send. (One is written up to half a minute after the crash, Margin often
    // running again by then. None from before the first start with them, or from while the person didn't want any sent.)
    private func readCrashes(_ then: @escaping () -> Void = {}) {
        let last = options.defaults.object(forKey: Self.crashesKey) as? Date
        options.defaults.set(options.now(), forKey: Self.crashesKey)
        guard answer != false, let since = last else { return then() }
        let folder = options.crashes, bundle = options.bundle
        Task { [weak self] in
            let found = await Task.detached(priority: .utility) { Self.crashes(in: folder, since: since, bundle: bundle) }.value
            for error in found { self?.counts(error) }
            then()
        }
    }
    nonisolated static func crashes(in folder: URL, since: Date, bundle: String) -> [MarginError] {
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.contentModificationDateKey, .fileSizeKey])) ?? []
        return files.filter { $0.lastPathComponent.hasPrefix("Margin-") && $0.pathExtension == "ips" }.compactMap { file -> MarginError? in
            guard let its = try? file.resourceValues(forKeys: [.contentModificationDateKey, .fileSizeKey]), let at = its.contentModificationDate, at > since, (its.fileSize ?? 0) < 8_000_000,
                  let text = try? String(contentsOf: file, encoding: .utf8) else { return nil }
            return crash(text, bundle: bundle)
        }
    }
    // A report is a line about it, then the whole of it, both JSON. Of all that only how far into Margin's own file each of its places is.
    nonisolated static func crash(_ text: String, bundle: String) -> MarginError? {
        func read(_ s: Substring?) -> [String: Any]? { s.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [String: Any] } }
        let parts = text.split(separator: "\n", maxSplits: 1)
        guard parts.count == 2, let about = read(parts.first), about["bug_type"] as? String == "309", about["bundleID"] as? String == bundle, let margin = about["app_version"] as? String,
              let all = read(parts.last), let images = all["usedImages"] as? [[String: Any]] else { return nil }
        let threads = all["threads"] as? [[String: Any]] ?? [], at = all["faultingThread"] as? Int ?? 0
        let frames = all["lastExceptionBacktrace"] as? [[String: Any]] ?? (threads.indices.contains(at) ? threads[at]["frames"] as? [[String: Any]] : nil) ?? []
        let own = frames.compactMap { f -> String? in
            guard let image = f["imageIndex"] as? Int, images.indices.contains(image), images[image]["name"] as? String == "Margin", let offset = f["imageOffset"] as? Int else { return nil }
            return "Margin+\(offset)"
        }
        return MarginError(.crash, Array(own.prefix(MarginError.most)), margin: margin)
    }

    // ---- asked, sent, thrown away ----

    // What the person says, in Settings or to the question.
    func answers(_ on: Bool) {
        options.defaults.set(on, forKey: Self.answerKey)
        onAnswer?()
        look()
    }
    func checks() { readCrashes { [weak self] in self?.look() } }
    func look() {
        switch answer {
        case false?:
            waiting = [:]
            saves()
        case nil:
            guard waiting.keys.contains(where: \.kind.isSeen), !asking, options.defaults.string(forKey: Self.askedKey) != options.margin,
                  let since = options.defaults.object(forKey: Self.sinceKey) as? Date, options.now().timeIntervalSince(since) > Self.asksAfter else { return }
            asking = true
            ask()
        case true?:
            guard !waiting.isEmpty, !sending else { return }
            sending = true
            let these = waiting
            Task { [weak self] in
                guard let self else { return }
                let said = await options.sends(address, Self.report(these, macos: options.macos))
                sending = false
                guard said != .later else { return }
                for (error, times) in these { waiting[error] = waiting[error].flatMap { $0 > times ? $0 - times : nil } }
                saves()
                Diagnostics.note("error reports: \(these.count) \(said == .taken ? "sent" : "not taken: thrown away")")
            }
        }
    }
    // (Once for each version, as long as it isn't answered; waited for till it can be seen.)
    private func ask() {
        guard asking, answer == nil, timer != nil else { return asking = false }
        guard asks() else { return DispatchQueue.main.asyncAfter(deadline: .now() + options.again) { [weak self] in self?.ask() } }
        asking = false
        options.defaults.set(options.margin, forKey: Self.askedKey)
    }

    // All that goes.
    static func report(_ errors: [MarginError: Int], macos: String) -> Data {
        (try? JSONSerialization.data(withJSONObject: ["macos": macos, "errors": list(errors)] as [String: Any], options: [.sortedKeys, .withoutEscapingSlashes])) ?? Data()
    }
    nonisolated static func macos(_ v: OperatingSystemVersion = ProcessInfo.processInfo.operatingSystemVersion) -> String {
        "\(v.majorVersion).\(v.minorVersion)" + (v.patchVersion > 0 ? ".\(v.patchVersion)" : "")
    }
    nonisolated static func post(_ address: URL, _ body: Data) async -> Sent {
        guard !PrivateCalls.inTests else { return .later }
        let c = URLSessionConfiguration.ephemeral
        (c.httpCookieStorage, c.urlCredentialStorage, c.urlCache, c.httpShouldSetCookies, c.timeoutIntervalForRequest) = (nil, nil, nil, false, 20)
        var request = URLRequest(url: address)
        (request.httpMethod, request.httpBody) = ("POST", body)
        // (Said otherwise by macOS itself: its version and the Mac's kind, and the person's languages.)
        for (name, value) in ["Content-Type": "application/json", "User-Agent": "Margin", "Accept-Language": "en"] { request.setValue(value, forHTTPHeaderField: name) }
        let session = URLSession(configuration: c)
        defer { session.finishTasksAndInvalidate() }
        guard let (_, said) = try? await session.data(for: request), let status = (said as? HTTPURLResponse)?.statusCode else { return .later }
        return status == 204 ? .taken : [400, 413].contains(status) ? .refused : .later
    }
}
