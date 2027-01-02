// Looking, downloading and putting in place, by Sparkle (scripts/sparkle.sh: which version, and how it gets into the app).
// Margin shows everything itself, so this is its user driver too: Sparkle's own windows never come up. One way for all of
// it, `checkForUpdates`, with what it's for (`Aim`) said beside it; Sparkle has one session at a time, and what's asked
// meanwhile waits for its end.
//
// What Sparkle checks: the feed's and the archive's signature (Ed25519, SUPublicEDKey), that the feed is this app's, that
// the version isn't older. What it leaves to Margin: that the app inside is signed by who signed this one
// (UpdateSigner), which it lets go when the archive's signature is right.
//
// Built only where the framework is (not in the app's tests, which have a stand-in).

#if canImport(Sparkle)
import AppKit
import Sparkle

final class SparkleEngine: NSObject, UpdateEngine {
    private enum Aim { case nothing, look, download, drop, restart }

    var says: (UpdateWord) -> Void = { _ in }
    var nightlies = false
    private(set) var takenForGone = false

    private let bundle: Bundle
    private lazy var updater = SPUUpdater(hostBundle: bundle, applicationBundle: bundle, userDriver: self, delegate: self)
    private var started = false
    private var aim = Aim.nothing
    private var after: Aim? // asked while a session was on
    private var ends: [UpdateWord] = [] // said once the session is over: what's asked for then can start at once
    private var found: ((SPUUserUpdateChoice) -> Void)? // a version found, waiting for the core's word
    private var item: SUAppcastItem?
    private var cancel: (() -> Void)?
    private var again: (() -> Void)? // the quit asked for once more
    private var expected: UInt64 = 0, came: UInt64 = 0, part = -1
    private var failures = 0 // looks that failed in a row, the internet there

    init(bundle: Bundle = .main) {
        self.bundle = bundle
        super.init()
    }

    // ---- what's asked ----

    func look() { run(.look) }
    func download() {
        if let found { (self.found, aim) = (nil, .download); return take(found) }
        run(.download)
    }
    func restart() { if let again { again() } else { run(.restart) } }
    func drop() { run(.drop) }
    func stop() {
        after = nil
        aim = .nothing
        ends = []
        if let found { self.found = nil; return found(.dismiss) }
        let cancel = cancel
        self.cancel = nil
        cancel?()
    }

    private func run(_ aim: Aim) {
        guard begin() else { return says(.failed("install")) }
        guard !updater.sessionInProgress else { after = aim; return }
        (self.aim, item, again) = (aim, nil, nil)
        updater.checkForUpdates()
    }

    private func begin() -> Bool {
        guard !started else { return true }
        do {
            // (Only what a request can't be without: neither this app's version nor the person's languages.)
            updater.userAgentString = "Margin"
            updater.httpHeaders = ["Accept-Language": "en"]
            updater.sendsSystemProfile = false
            updater.automaticallyChecksForUpdates = false // (when to look is the core's)
            updater.automaticallyDownloadsUpdates = false
            try updater.start()
            started = true
        } catch { Diagnostics.warn("updates: they can't be looked for: \(error.localizedDescription)") }
        return started
    }

    // ---- a version ----

    // Downloaded, if there's room for it: the archive, what's in it, and the one in use meanwhile.
    private func take(_ reply: @escaping (SPUUserUpdateChoice) -> Void) {
        let needed = Int64(min(item?.contentLength ?? 0, 1 << 40)) * 4 + 50_000_000
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
        let free = (try? caches?.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]))?.volumeAvailableCapacityForImportantUsage
        if let free, free < needed {
            Diagnostics.note("updates: \(free / 1_000_000) MB free, \(needed / 1_000_000) needed")
            ends = [.failed("space")]
            return reply(.dismiss)
        }
        reply(.install)
    }

    // It waits for the quit from here on (`.dismiss`), if it's from who made this one; else it's thrown away (`.skip`).
    private func check(_ version: String, _ reply: @escaping (SPUUserUpdateChoice) -> Void) {
        let id = bundle.bundleIdentifier ?? ""
        Task { @MainActor in
            let waiting = await Task.detached(priority: .utility) { () -> (there: Int, ours: Bool) in
                let all = UpdateSigner.waiting(version, bundle: id)
                return (all.count, !all.isEmpty && all.allSatisfy { UpdateSigner.isOurs($0) })
            }.value
            guard aim != .nothing, aim != .drop else { return reply(.skip) } // (let go of meanwhile)
            if !waiting.ours { Diagnostics.warn("updates: \(version) isn't signed as this Margin is (\(waiting.there) found): thrown away") }
            ends = [waiting.ours ? .staged(version) : .failed(waiting.there == 0 ? "install" : "signature")]
            reply(waiting.ours ? .dismiss : .skip)
        }
    }

    // Why it failed, by the core's names, going by how far it was and what's underneath.
    private func why(_ error: NSError) -> String {
        var all = [error]
        while let under = all.last?.userInfo[NSUnderlyingErrorKey] as? NSError, all.count < 8 { all.append(under) }
        let is_ = { (domain: String, codes: [Int]) in all.contains { $0.domain == domain && codes.contains($0.code) } }
        if is_(NSPOSIXErrorDomain, [Int(ENOSPC), Int(EDQUOT)]) || is_(NSCocoaErrorDomain, [NSFileWriteOutOfSpaceError]) { return "space" }
        let offline = [NSURLErrorNotConnectedToInternet, NSURLErrorNetworkConnectionLost, NSURLErrorCannotFindHost, NSURLErrorDNSLookupFailed,
                       NSURLErrorCannotConnectToHost, NSURLErrorTimedOut, NSURLErrorDataNotAllowed, NSURLErrorInternationalRoamingOff]
        if item == nil { return is_(NSURLErrorDomain, offline) ? "offline" : "feed" }
        if is_(SUSparkleErrorDomain, [Int(SUError.signatureError.rawValue), Int(SUError.validationError.rawValue)]) { return "signature" }
        if is_(SUSparkleErrorDomain, [Int(SUError.downloadError.rawValue), Int(SUError.unarchivingError.rawValue)]) { return is_(NSURLErrorDomain, [NSURLErrorNotConnectedToInternet]) ? "offline" : "download" }
        return "install"
    }

    private func forget() { (found, cancel, item) = (nil, nil, nil) }
}

extension SparkleEngine: SPUUserDriver {
    func show(_ request: SPUUpdatePermissionRequest, reply: @escaping (SUUpdatePermissionResponse) -> Void) {
        reply(SUUpdatePermissionResponse(automaticUpdateChecks: false, sendSystemProfile: false)) // (never asked: the Info.plist says it)
    }
    func showUserInitiatedUpdateCheck(cancellation: @escaping () -> Void) {
        if aim == .nothing { cancellation() } else { cancel = cancellation }
    }
    func showUpdateFound(with item: SUAppcastItem, state: SPUUserUpdateState, reply: @escaping (SPUUserUpdateChoice) -> Void) {
        cancel = nil
        self.item = item
        failures = 0
        let waits = state.stage == .installing, version = item.versionString
        guard !item.isInformationOnlyUpdate else { ends = [.nothing]; return reply(.dismiss) }
        switch aim {
        case .nothing: reply(waits ? .skip : .dismiss)
        case .drop: reply(waits ? .skip : .dismiss)
        case .restart: waits ? reply(.install) : take(reply) // (gone since, a logout: once more, then at once)
        case .look where waits, .download where waits: check(version, reply)
        case .download: take(reply)
        case .look:
            found = reply
            says(.found(version, password: UpdatePlace.takesPassword(bundle.bundleURL)))
        }
    }
    func showUpdateReleaseNotes(with downloadData: SPUDownloadData) {}
    func showUpdateReleaseNotesFailedToDownloadWithError(_ error: any Error) {}
    func showUpdateNotFoundWithError(_ error: any Error, acknowledgement: @escaping () -> Void) {
        failures = 0
        let reason = ((error as NSError).userInfo[SPUNoUpdateFoundReasonKey] as? NSNumber)?.int32Value
        if aim != .nothing, aim != .drop { ends = [reason == SPUNoUpdateFoundReason.systemIsTooOld.rawValue ? .needsNewerMac : .nothing] }
        acknowledgement()
    }
    func showUpdaterError(_ error: any Error, acknowledgement: @escaping () -> Void) {
        let error = error as NSError, why = why(error)
        if item == nil { failures = why == "offline" ? 0 : failures + 1 }
        Diagnostics.note("updates: \(why): \(error.localizedDescription) (\(error.domain) \(error.code))")
        if aim != .nothing, aim != .drop { ends = [.failed(why)] }
        acknowledgement()
    }
    func showDownloadInitiated(cancellation: @escaping () -> Void) {
        (expected, came, part) = (0, 0, -1)
        if aim == .nothing { cancellation() } else { cancel = cancellation }
    }
    func showDownloadDidReceiveExpectedContentLength(_ expectedContentLength: UInt64) { expected = expectedContentLength }
    func showDownloadDidReceiveData(ofLength length: UInt64) {
        came += length
        let all = max(expected, item?.contentLength ?? 0)
        guard all > 0, case let now = Int(min(100, came * 100 / all)), now != part else { return }
        part = now
        says(.progress(now))
    }
    func showDownloadDidStartExtractingUpdate() {
        cancel = nil // (from here it can only be thrown away once it's done)
        says(.unpacking)
    }
    func showExtractionReceivedProgress(_ progress: Double) {}
    func showReady(toInstallAndRelaunch reply: @escaping (SPUUserUpdateChoice) -> Void) {
        guard aim != .nothing, aim != .drop, let version = item?.versionString else { return reply(.skip) }
        check(version) { [weak self] choice in
            // (A restart that had to bring it once more: at once now.)
            guard self?.aim == .restart, choice == .dismiss else { return reply(choice) }
            self?.ends = []
            reply(.install)
        }
    }
    func showInstallingUpdate(withApplicationTerminated applicationTerminated: Bool, retryTerminatingApplication: @escaping () -> Void) {
        again = applicationTerminated ? nil : retryTerminatingApplication
        guard applicationTerminated, !takenForGone else { return }
        takenForGone = true
        Diagnostics.warn("updates: \(item?.versionString ?? "a version") is put in this Margin's place while it runs: macOS said it doesn't")
    }
    func showUpdateInstalledAndRelaunched(_ relaunched: Bool, acknowledgement: @escaping () -> Void) { acknowledgement() }
    func dismissUpdateInstallation() { forget() }
}

extension SparkleEngine: SPUUpdaterDelegate {
    func allowedChannels(for updater: SPUUpdater) -> Set<String> { nightlies ? ["nightly"] : [] }
    // The second address, should the first not answer with a feed of Margin's twice in a row: every other time from then on.
    func feedURLString(for updater: SPUUpdater) -> String? {
        guard failures >= 2, failures % 2 == 0 else { return nil } // (the Info.plist's)
        return bundle.object(forInfoDictionaryKey: "MarginUpdatesElsewhere") as? String
    }
    // What the feed says beside the versions (scripts/updates.mts `feedText`): only one that Margin signed.
    func updater(_ updater: SPUUpdater, didFinishLoading appcast: SUAppcast) {
        guard appcast.signingValidationStatus == .succeeded else { return }
        says(.store(appcast.items.lazy.compactMap { $0.propertiesDictionary["margin:chromeStore"] as? String }.first))
    }
    func updater(_ updater: SPUUpdater, shouldDownloadReleaseNotesForUpdate updateItem: SUAppcastItem) -> Bool { false }
    func updater(_ updater: SPUUpdater, didFinishUpdateCycleFor updateCheck: SPUUpdateCheck, error: (any Error)?) {
        forget()
        let words = ends, next = after
        (ends, after, aim) = ([], nil, .nothing)
        // (Its session is over only after this.)
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            words.forEach(says)
            if let next, after == nil { run(next) }
        }
    }
}
#endif
