// The person's downloads: the folder the Library's Downloads shows (their own Downloads folder once they press Show My
// Downloads, or one they pick), kept until Stop Showing and the same in every window; and, while Margin or a page it shows
// is in front, a download's start, progress and end, told to Margin's windows for the sidebar's card and the Library.
//
// - What's read: that one folder, never without that yes (decisions/2026-12-28-downloads-seen.md). The UI gets opaque
//   ids, names, sizes and dates, never a path.
// - How a download is told (`DownloadsSeen`, pure): each browser writes to a file of its own beside the finished one's
//   place (Safari's `.download`, Chrome's, Edge's and Brave's `.crdownload`, Firefox's `.part`): it comes, a download has
//   started; its place taken by the finished file, it's done; gone with nothing in its place, it was cancelled. One over
//   before the folder is read again is known by the browser's mark on it (macOS's quarantine).
// - How far: macOS's own progress of a file (`Progress`, published by Safari and Chrome, as the Finder shows it), else
//   only the bytes so far.
// - A private page open: nothing is told, what was coming before it included, until the last one is closed. What came
//   meanwhile is never told, and its name is kept in memory only, for one thing: Ask isn't given it (`askRows`) for as long
//   as Margin runs. The file itself is an ordinary one: started again, Margin knows no more of where it came from, and Ask may
//   be told its name as any other's in that folder (PRIVACY.md says so).
// - Cost: the folder is read when it changes, and twice a second only while something is coming.
import AppKit

/// What a listing of the downloads folder says, one after another: what started, moved on, finished or went.
nonisolated struct DownloadsSeen: Sendable {
    struct Entry: Equatable, Sendable { var name: String, size = 0, folder = false, fromBrowser = false }
    /// `name`: the finished file's, "" while its browser hasn't said it. `partial`: the file it's written to.
    struct Item: Equatable, Sendable { var id: String, name: String, partial: String, size: Int }
    enum Change: Equatable, Sendable { case started(Item), moved(Item), finished(Item), gone(Item) }

    static let partials: Set<String> = ["download", "crdownload", "part"]
    static func isPartial(_ name: String) -> Bool { partials.contains((name as NSString).pathExtension.lowercased()) }
    /// The finished file's name, from its partial's: "" for Chrome's "Unconfirmed 1234.crdownload", which has none yet;
    /// Firefox's "report.k3Jd_x9-.pdf.part" is "report.pdf".
    static func final(_ partial: String) -> String {
        let name = (partial as NSString).deletingPathExtension, kind = (partial as NSString).pathExtension.lowercased()
        if kind == "crdownload", name.hasPrefix("Unconfirmed "), name.dropFirst(12).allSatisfy(\.isNumber) { return "" }
        guard kind == "part" else { return name }
        var parts = name.components(separatedBy: ".")
        guard let at = parts.lastIndex(where: { $0.count == 8 && $0.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "_") } }),
              at > 0, at >= parts.count - 3 else { return name }
        parts.remove(at: at)
        return parts.joined(separator: ".")
    }

    private var names: Set<String>? // the listing before (nil: none yet)
    private(set) var running: [Item] = []
    var known: Set<String> { names ?? [] }
    var isFirst: Bool { names == nil }

    mutating func take(_ now: [Entry], id: () -> String) -> [Change] {
        let before = names
        names = Set(now.map(\.name))
        // (The first look: what's there was there before, a download paused last week among them.)
        guard let before else { return [] }
        let there = Dictionary(now.map { ($0.name, $0) }, uniquingKeysWith: { a, _ in a })
        var fresh = now.filter { !before.contains($0.name) }
        func whole(_ e: Entry) -> Bool { !Self.isPartial(e.name) && (e.folder || e.size > 0) }
        var out: [Change] = [], kept: [Item] = []
        for var item in running {
            if let its = there[item.partial] {
                if its.size != item.size { item.size = its.size; out.append(.moved(item)) }
                kept.append(item)
                continue
            }
            // Written to another file now: Chrome's, once it knows its name.
            if let at = fresh.firstIndex(where: { Self.isPartial($0.name) && (item.name.isEmpty || Self.final($0.name) == item.name) }) {
                let to = fresh.remove(at: at)
                item.partial = to.name; item.name = Self.final(to.name); item.size = to.size
                out.append(.moved(item))
                kept.append(item)
                continue
            }
            // Done: the file of its name; else what came as it went: an archive Safari opened, or one never named.
            let stem = (item.name as NSString).deletingPathExtension
            let done = item.name.isEmpty ? fresh.first(where: whole)
                : there[item.name].flatMap { whole($0) ? $0 : nil } ?? fresh.first { whole($0) && (item.name.hasPrefix($0.name) || $0.name.hasPrefix(stem)) }
            if let done {
                fresh.removeAll { $0.name == done.name }
                item.name = done.name; item.size = done.folder ? item.size : done.size
                out.append(.finished(item))
            } else { out.append(.gone(item)) }
        }
        running = kept
        for e in fresh where Self.isPartial(e.name) {
            let item = Item(id: id(), name: Self.final(e.name), partial: e.name, size: e.size)
            running.append(item)
            out.append(.started(item))
        }
        // One that came and went between two looks. (Not the file a running one is about to give its place to.)
        for e in fresh where e.fromBrowser && whole(e) && !running.contains(where: { $0.name == e.name }) {
            out.append(.finished(Item(id: id(), name: e.name, partial: "", size: e.size)))
        }
        return out
    }
}

final class Downloads {
    struct Options {
        var defaults = UserDefaults.standard
        // The person's own Downloads folder (a test: a folder of its own).
        var standard = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        var progress = true // macOS's own progress of the files asked for
        var tick: TimeInterval = 0.5
    }
    static let folderKey = "MarginLibraryDownloads" // the folder's path, once the person said yes
    static let offeredKey = "MarginLibraryDownloadsOffered"

    let options: Options
    /// Whether what's downloaded now is from a page in Margin: Margin or a browser it shows a page of is the app in front.
    var inFront: () -> Bool = { true }
    /// Whether a private page is open in Margin, or was a moment ago (HostPrivate.swift).
    var privateOpen: () -> Bool = { false }
    /// A message for Margin's windows' pages.
    var tell: (JSONObject) -> Void = { _ in }

    private(set) var folder: URL?
    private var files: [String: URL] = [:] // an id the UI was given → its file
    // Only what the person has already let the Library list. A list never includes a path.
    var askRows: [[String: String]] {
        guard folder != nil else { return [] }
        return files.filter { !unsaid.contains($0.value.lastPathComponent) }.prefix(200).map { ["id": $0.key, "name": $0.value.lastPathComponent] }
    }
    private var ids: [String: String] = [:] // a path → its id, the same at every reading
    private var seen = DownloadsSeen()
    private var quiet: Set<String> = [] // running, but not from Margin: never said
    private var unsaid: Set<String> = [] // the names of what came while a private page was open
    private var its: Set<String> = [] // ...those of them still running, by id
    private var later: [String: (item: DownloadsSeen.Item, state: String)] = [:] // told before a private page was open: how it is, for as it's closed
    private var watch: DispatchSourceFileSystemObject?
    private var subscription: Any?
    private var coming: [Progress] = []
    private var looking = false, again = false
    private var timer: Timer?, still = 0 // how many looks found nothing new
    private var askedAt = Date.distantPast // a download link pressed in a page

    init(options: Options = Options()) {
        self.options = options
        if let path = options.defaults.string(forKey: Self.folderKey), !path.isEmpty { folder = URL(fileURLWithPath: path, isDirectory: true) }
        // (A folder on a disk plugged in again.)
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didMountNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.start() }
        }
    }

    /// Watches the folder shown, if the person has said yes to one (at start, and as they do).
    func start() {
        guard let folder else { return }
        if let watch {
            guard !Self.same(Int32(watch.handle), folder) else { return }
            stop() // (another folder has its place)
        }
        let fd = open(folder.path, O_EVTONLY)
        guard fd >= 0 else { return } // (gone, or macOS refused it: the Library says so when it's asked)
        let source = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: [.write, .delete, .rename, .revoke], queue: .main)
        source.setEventHandler { [weak self, weak source] in MainActor.assumeIsolated {
            guard let self, let source, source === self.watch else { return }
            // (The folder itself gone from there, its disk maybe: what's in its place now, or nothing until it's back.)
            if source.data.isDisjoint(with: [.delete, .rename, .revoke]) { self.look() } else { self.stop(); self.start() }
        } }
        source.setCancelHandler { close(fd) }
        watch = source
        source.resume()
        if options.progress {
            subscription = Progress.addSubscriber(forFileURL: folder) { [weak self] progress in
                Task { @MainActor [weak self] in self?.coming.append(progress) }
                return { [weak self] in Task { @MainActor [weak self] in self?.coming.removeAll { $0 === progress } } }
            }
        }
        look()
    }
    /// Whether what's watched is still the folder at that place.
    private static func same(_ fd: Int32, _ folder: URL) -> Bool {
        var watched = stat(), there = stat()
        return fstat(fd, &watched) == 0 && stat(folder.path, &there) == 0 && watched.st_dev == there.st_dev && watched.st_ino == there.st_ino
    }

    func stop() {
        watch?.cancel()
        watch = nil
        if let subscription { Progress.removeSubscriber(subscription) }
        subscription = nil
        coming = []
        again = false
        timer?.invalidate()
        timer = nil
        for item in seen.running where !quiet.contains(item.id) { say(item, "gone", anyway: true) }
        seen = DownloadsSeen()
        (quiet, its, later) = ([], [], [:])
    }

    /// A download link pressed in a page Margin shows (the core's word, session/visits.rs). With no folder shown yet, whether
    /// to offer it: once.
    func asked() -> Bool {
        askedAt = Date()
        guard folder == nil, !options.defaults.bool(forKey: Self.offeredKey) else { return false }
        options.defaults.set(true, forKey: Self.offeredKey)
        return true
    }

    private func show(_ url: URL?) {
        stop()
        folder = url
        files = [:]
        ids = [:]
        if let url { options.defaults.set(url.path, forKey: Self.folderKey) } else { options.defaults.removeObject(forKey: Self.folderKey) }
        start()
    }

    // ---- what the folder says ----

    private func look() {
        guard let folder else { return }
        if looking { again = true; return }
        looking = true
        let known = seen.known
        Task {
            let now = await Task.detached(priority: .utility) { Self.list(folder, known: known) }.value
            looking = false
            guard folder == self.folder, watch != nil else { return }
            guard let now else { return stop() } // (not to be read now: watched again as the Library asks)
            took(now, in: folder)
            if again { again = false; look() }
        }
    }

    private func took(_ now: [DownloadsSeen.Entry], in folder: URL) {
        let hidden = privateOpen(), first = seen.isFirst, before = seen.known
        let changes = seen.take(now, id: { UUID().uuidString })
        still = changes.isEmpty ? still + 1 : 0
        if hidden, !first { unsaid.formUnion(now.map(\.name).filter { !before.contains($0) }) }
        if !hidden { for (item, state) in later.values { say(item, state) }; later = [:] }
        for change in changes {
            switch change {
            case .moved(let item) where its.contains(item.id): unsaid.formUnion([item.name, item.partial])
            case .finished(let item) where its.remove(item.id) != nil:
                unsaid.insert(item.name)
                quiet.remove(item.id)
            case .started(let item) where hidden:
                its.insert(item.id)
                quiet.insert(item.id)
                unsaid.insert(item.name)
            case .started(let item):
                if inFront() || Date().timeIntervalSince(askedAt) < 30 { say(item, "running") } else { quiet.insert(item.id) }
            case .moved: break // (said below, with how far it is)
            case .finished(let item):
                let url = folder.appendingPathComponent(item.name)
                if quiet.remove(item.id) != nil { continue }
                if item.partial.isEmpty, hidden { continue }
                if item.partial.isEmpty, !inFront(), Date().timeIntervalSince(askedAt) > 30 { continue }
                files[item.id] = url
                say(item, "done")
            case .gone(let item):
                its.remove(item.id)
                if quiet.remove(item.id) == nil { say(item, "gone") }
            }
        }
        let running = seen.running.filter { !quiet.contains($0.id) }
        for item in running { say(item, "running") }
        // (The folder says nothing of a file growing in it.)
        // (One that stands still, paused or its connection gone: looked at ten times less often until it goes on.)
        let every = still > 20 ? options.tick * 10 : options.tick
        if running.isEmpty, later.isEmpty { timer?.invalidate(); timer = nil }
        else if timer?.timeInterval != every {
            timer?.invalidate()
            timer = Timer.scheduledTimer(withTimeInterval: every, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.look() } }
        }
    }

    private func row(_ item: DownloadsSeen.Item, _ state: String) -> JSONObject {
        var row: JSONObject = ["id": item.id, "title": item.name, "state": state, "size": item.size]
        // (Said for the file it's written to, or for the one it'll be.)
        if state == "running", let p = coming.last(where: { p in
            guard let name = p.fileURL?.lastPathComponent else { return false }
            return name == item.partial || (!item.name.isEmpty && name == item.name)
        }), !p.isIndeterminate, p.totalUnitCount > 0 { row["part"] = min(max(p.fractionCompleted, 0), 1) }
        return row
    }
    private func say(_ item: DownloadsSeen.Item, _ state: String, anyway: Bool = false) {
        if !anyway, privateOpen() { later[item.id] = (item, state); return }
        tell(["type": "download", "item": row(item, state)])
    }

    /// The folder's names and sizes, a partial's own size (Safari's is a folder); whether a new one is a browser's download.
    nonisolated static func list(_ folder: URL, known: Set<String>) -> [DownloadsSeen.Entry]? {
        let keys: Set<URLResourceKey> = [.isDirectoryKey, .fileSizeKey]
        guard let urls = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: Array(keys), options: [.skipsHiddenFiles]) else { return nil }
        return urls.map { url in
            let v = try? url.resourceValues(forKeys: keys), name = url.lastPathComponent
            var entry = DownloadsSeen.Entry(name: name, size: v?.fileSize ?? 0, folder: v?.isDirectory == true)
            if entry.folder, DownloadsSeen.isPartial(name) {
                let inside = (try? FileManager.default.contentsOfDirectory(at: url, includingPropertiesForKeys: [.fileSizeKey])) ?? []
                entry.size = inside.reduce(0) { $0 + ((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
            }
            if !known.isEmpty, !known.contains(name), !DownloadsSeen.isPartial(name) { entry.fromBrowser = fromBrowser(url) }
            return entry
        }
    }
    /// macOS's mark on a file a browser downloaded: which app, and that it came from the web.
    nonisolated static func fromBrowser(_ url: URL) -> Bool {
        guard let marks = try? url.resourceValues(forKeys: [.quarantinePropertiesKey]).quarantineProperties else { return false }
        if let bundle = marks[kLSQuarantineAgentBundleIdentifierKey as String] as? String { return Browsers.bundles.contains(bundle) }
        return marks[kLSQuarantineTypeKey as String] as? String == kLSQuarantineTypeWebDownload as String
    }

    // ---- the Library's Downloads ----

    /// `{}`: the folder's files, `{ allowed: false }` before the person's yes; `allow`, `choose`, `forget`: that yes, for
    /// their own Downloads folder or another, and its end; `open`, `reveal`: a file by the id it was given.
    func request(_ p: JSONObject) async -> JSONObject {
        if let id = (p["open"] ?? p["reveal"]) as? String {
            guard let file = files[id], FileManager.default.fileExists(atPath: file.path) else { return ["error": "missing"] }
            if p["open"] != nil { NSWorkspace.shared.open(file) } else { NSWorkspace.shared.activateFileViewerSelecting([file]) }
            return ["ok": true]
        }
        if p["forget"] as? Bool == true { show(nil) }
        if p["allow"] as? Bool == true { show(options.standard) }
        if p["choose"] as? Bool == true, let picked = await choose() { show(picked) }
        guard let folder else { return ["allowed": false, "rows": []] }
        let name = FileManager.default.displayName(atPath: folder.path)
        let look = await Task.detached { Self.look(folder) }.value
        guard folder == self.folder else { return await request([:]) } // (another picked meanwhile: its own)
        start() // (let in since the start)
        switch look {
        case .refused: return ["allowed": true, "folder": name, "error": "refused", "rows": []]
        case .missing: return ["allowed": true, "folder": name, "error": "missing", "rows": []]
        case .files(let entries):
            let rows: [JSONObject] = entries.map { ["id": id(of: $0.url), "title": $0.url.lastPathComponent, "kind": $0.kind, "at": $0.at, "size": $0.size] }
            return ["allowed": true, "folder": name, "rows": rows, "running": seen.running.filter { !quiet.contains($0.id) }.map { row($0, "running") }]
        }
    }
    private func id(of url: URL) -> String {
        let id = ids[url.path] ?? UUID().uuidString
        ids[url.path] = id
        files[id] = url
        return id
    }
    private func choose() async -> URL? {
        let panel = NSOpenPanel()
        panel.title = "Choose a Downloads Folder"
        panel.prompt = "Choose"
        panel.directoryURL = folder ?? options.standard
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.allowsMultipleSelection = false
        panel.overMargin()
        NSApp.activate()
        let response = await withCheckedContinuation { done in panel.begin { done.resume(returning: $0) } }
        return response == .OK ? panel.url : nil
    }

    enum Look: Sendable { case files([Workspace.FileEntry]), refused, missing }
    nonisolated static func look(_ folder: URL) -> Look {
        if let entries = Workspace.entries(folder) { return .files(entries) }
        return Workspace.refused(folder) ? .refused : .missing
    }
}
