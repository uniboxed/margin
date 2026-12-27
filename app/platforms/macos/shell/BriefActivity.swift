import Foundation

// Session-only unless the space opts into seven-day storage. Keep the last time Margin showed an app, never the contents of its windows.
// A summary is independent of the activity switch and requires a separate native Save press.
final class BriefActivity {
    private struct App: Codable {
        let space: String
        let bundle: String
        let name: String
        let at: Double
    }
    private struct Summary: Codable {
        let space: String
        let title: String
        let text: String
        let at: Double
    }
    private var enabled = Set<String>()
    private var apps: [App] = []
    private var summaries: [Summary] = []
    private var pending: Task<Void, Never>?
    private var last: String?

    private struct Archive: Codable {
        let version: Int
        let spaces: Set<String>
        let enabled: Set<String>
        let apps: [App]
        let summaries: [Summary]
    }
    private var remembered = Set<String>()
    private var file: URL?
    private var failed = false
    private var unreadable = false
    private var clock: () -> Double = { (Date().timeIntervalSince1970 * 1000).rounded() }
    private var expiration: Timer?
    var onExpiration: (() -> Void)?
    private let week: Double = 7 * 24 * 60 * 60 * 1000

    func start(file: URL, spaces: Set<String>, now: @escaping () -> Double = { (Date().timeIntervalSince1970 * 1000).rounded() }) {
        self.file = file
        clock = now
        guard FileManager.default.fileExists(atPath: file.path) else { return }
        unreadable = true
        do {
            let bytes = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? Int.max
            guard bytes <= 512 * 1024 else { failed = true; return }
            let saved = try JSONDecoder().decode(Archive.self, from: Data(contentsOf: file))
            guard saved.version == 1 else { failed = true; return }
            unreadable = false
            remembered = saved.spaces.intersection(spaces)
            enabled = saved.enabled.intersection(remembered)
            apps = Array(saved.apps.filter { enabled.contains($0.space) && !$0.name.isEmpty && !$0.bundle.isEmpty }.prefix(128))
            summaries = Array(saved.summaries.filter {
                remembered.contains($0.space) && !$0.text.isEmpty && $0.text.utf16.count <= 400
            }.prefix(32))
            persist()
        } catch { failed = true }
    }

    // Prune on launch, on writes and at the next expiry. A sleeping Mac may resume after the timer was due.
    private func prune() -> Bool {
        let now = clock()
        let count = apps.count + summaries.count
        apps.removeAll { remembered.contains($0.space) && ($0.at <= now - week || $0.at > now) }
        summaries.removeAll { remembered.contains($0.space) && ($0.at <= now - week || $0.at > now) }
        return count != apps.count + summaries.count
    }

    private func persist() {
        guard let file, !unreadable else { return }
        expiration?.invalidate()
        expiration = nil
        _ = prune()
        let archive = Archive(version: 1, spaces: remembered, enabled: enabled.intersection(remembered),
                              apps: apps.filter { remembered.contains($0.space) },
                              summaries: summaries.filter { remembered.contains($0.space) })
        if let oldest = (archive.apps.map(\.at) + archive.summaries.map(\.at)).min() {
            let timer = Timer(timeInterval: max(1, (oldest + week - clock()) / 1000), repeats: false) { [weak self] _ in
                MainActor.assumeIsolated {
                    self?.persist()
                    self?.onExpiration?()
                }
            }
            RunLoop.main.add(timer, forMode: .common)
            expiration = timer
        }
        do {
            let fm = FileManager.default
            if remembered.isEmpty {
                if fm.fileExists(atPath: file.path) { try fm.removeItem(at: file) }
            } else {
                try fm.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true,
                                       attributes: [.posixPermissions: 0o700])
                let data = try JSONEncoder().encode(archive)
                guard data.count <= 512 * 1024 else { failed = true; return }
                try data.write(to: file, options: .atomic)
                try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
            }
            failed = false
        } catch { failed = true }
    }

    func change(_ action: String, space: String) {
        switch action {
        case "retry":
            if failed { persist() }
            return
        case "remember":
            guard file != nil, !unreadable else { failed = true; return }
            remembered.insert(space)
        case "forget":
            remembered.remove(space)
        case "enable":
            enabled.insert(space)
        case "disable":
            enabled.remove(space)
            apps.removeAll { $0.space == space }
            last = nil
        case "clear":
            summaries.removeAll { $0.space == space }
        default: return
        }
        if remembered.contains(space) || action == "forget" { persist() }
    }

    func forgetMissingSpaces(_ spaces: Set<String>) {
        let removed = !remembered.isSubset(of: spaces)
        remembered.formIntersection(spaces)
        enabled.formIntersection(spaces)
        apps.removeAll { !spaces.contains($0.space) }
        summaries.removeAll { !spaces.contains($0.space) }
        if removed { persist() }
    }

    func stop() {
        pending?.cancel()
        pending = nil
        last = nil
        if !remembered.isEmpty || failed { persist() }
        expiration?.invalidate()
        expiration = nil
        file = nil
        failed = false
        unreadable = false
        onExpiration = nil
        forgetMissingSpaces([])
    }

    func record(space: String, bundle: String, name: String, at: Double) {
        guard enabled.contains(space), !bundle.isEmpty, !name.isEmpty, at.isFinite else { return }
        apps.removeAll { $0.space == space && $0.bundle == bundle }
        apps.insert(App(space: space, bundle: bundle, name: String(name.prefix(100)), at: at), at: 0)
        let evicted = apps.count > 128 ? apps.removeLast().space : nil
        if remembered.contains(space) || evicted.map(remembered.contains) == true { persist() }
    }

    func save(space: String, title: String, text: String, at: Double) {
        guard !text.isEmpty, text.utf16.count <= 400, at.isFinite else { return }
        let title = String(title.prefix(100))
        summaries.removeAll { $0.space == space && $0.title == title && $0.text == text }
        summaries.insert(Summary(space: space, title: title, text: text, at: at), at: 0)
        var count = 0
        summaries.removeAll { row in
            guard row.space == space else { return false }
            count += 1
            return count > 8
        }
        let evicted = summaries.count > 32 ? summaries.removeLast().space : nil
        if remembered.contains(space) || evicted.map(remembered.contains) == true { persist() }
    }

    // `showsApps`: App activity's switch. Off, the names kept earlier are left out until it's on again or they expire.
    func snapshot(space: String, showsApps: Bool = true) -> JSONObject {
        if !remembered.isEmpty && prune() { persist() }
        let recent: [JSONObject] = !showsApps ? [] : apps.lazy.filter { $0.space == space }.prefix(8).map {
            ["name": $0.name, "at": $0.at]
        }
        let saved: [JSONObject] = summaries.lazy.filter { $0.space == space }.prefix(8).map {
            ["title": $0.title, "text": $0.text, "at": $0.at]
        }
        return ["enabled": enabled.contains(space), "apps": recent, "summaries": saved,
                "remembered": remembered.contains(space), "storageError": failed, "unreadable": unreadable]
    }

    // Build a reviewable chat attachment on demand, using only the fields already shown
    // in Brief. Never copy browser source identifiers, links, calendar data or bundle ids.
    func passage(space: String, digest: JSONObject, showsApps: Bool = true) -> String {
        let activity = snapshot(space: space, showsApps: showsApps)
        let pages = (digest["groups"] as? [JSONObject] ?? []).flatMap { $0["tabs"] as? [JSONObject] ?? [] }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd HH:mm"
        func lines(_ rows: [JSONObject], _ kind: String, _ field: String, limit: Int) -> [String] {
            rows.prefix(limit).compactMap { row in
                guard let title = row[field] as? String, !title.isEmpty, let at = row["at"] as? Double, at.isFinite else { return nil }
                let date = formatter.string(from: Date(timeIntervalSince1970: at / 1000))
                let summary = (row["text"] as? String).map { " — " + $0 } ?? ""
                return "\(kind) · \(date) · \(title)\(summary)"
            }
        }
        let saved = lines(activity["summaries"] as? [JSONObject] ?? [], "Summary saved", "title", limit: 8)
        let apps = lines(activity["apps"] as? [JSONObject] ?? [], "App shown", "name", limit: 8)
        let web = lines(pages, "Recent page", "title", limit: 10)
        var result = ""
        for i in 0..<max(saved.count, apps.count, web.count) {
            for group in [saved, apps, web] where i < group.count {
                let row = group[i]
                if result.count + row.count + 1 <= 1800 { result += (result.isEmpty ? "" : "\n") + row }
            }
        }
        return result
    }

    // Coalesce host events outside the session's core callback. No polling, background
    // Accessibility reads, or model requests. Ignore transient switches and failed shows.
    func changed(_ shell: Shell) {
        guard !enabled.isEmpty, pending == nil else { return } // (first: the switch is read from the kept settings)
        guard shell.smartEnabled("smartApps") else { return } // App activity off (or Smart Intelligence off): record nothing new.
        pending = Task { [weak self, weak shell] in
            guard !Task.isCancelled, let self else { return }
            pending = nil
            guard let shell, let session = shell.hosted, let window = session.hostingWindow,
                  let item = session.shown[window],
                  let controller = shell.marginWindows?.controllers.first(where: { $0.id == window }),
                  controller.pageState == .shown else { last = nil; return }
            guard last != item else { return }
            guard let source = shell.chatSource(controller), source.profile == nil,
                  let bundle = source.appBundle, enabled.contains(source.space) else { last = nil; return }
            last = item
            record(space: source.space, bundle: bundle, name: source.title, at: shell.library.now())
            shell.briefSettings.morning.publish(shell)
        }
    }
}
