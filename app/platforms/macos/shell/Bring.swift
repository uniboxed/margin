// Set Up. One reader and one choice per library. The page only knows the public part of a source.
import AppKit
import UniformTypeIdentifiers
import MarginCore

extension Library {
    @discardableResult func bring(_ name: String, _ arg: JSONObject = [:], reading: BringReading? = nil) -> JSONObject {
        let request = KeysCore.json(["name": name, "arg": arg, "at": now()])
        return KeysCore.bytes(request) { p, n in
            KeysCore.answer { margin_bring(corePointer, reading?.pointer, p, n, $0) }
        } as? JSONObject ?? ["type": "import", "step": "failed", "why": "broken"]
    }
    var startMark: JSONObject { liveValues("settings")["firstStart"] as? JSONObject ?? ["is": "before"] }
}

final class Bring {
    private var just: JSONObject?
    private var busy: String?
    private var panel: NSOpenPanel?
    private var work: Task<BringReading, Error>?
    private var iconWork: Task<[String: String], Never>?
    private var expiry: Task<Void, Never>?
    private var generation = 0
    private var files: BringFiles?
    private var embedded = [String: String]()
    private var images = [String: String]()
    private var grant: URL?
    private var owner: Int?
    var login: (() -> Bool)?
    var setLogin: ((Bool) -> Void)?
    var finish: (() -> Void)?
    var again: (() -> Void)?
    private let libraryFolder = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library", isDirectory: true)

    private func tell(_ shell: Shell, _ msg: JSONObject, _ window: Int?, except: Int? = nil) {
        guard let text = jsonString(msg) else { return }
        // A read and its result belong to the app. Only the window asking for the list or details
        // needs its reply. Never keep a reading (which can include titles) in the window's history.
        let local = ["sources", "left", "failed"].contains(msg["step"] as? String ?? "")
        for c in shell.marginWindows?.controllers ?? [] where c.id != except && (!local || window == nil || c.id == window) {
            // A page asks while it's being drawn (Set Up at the first start): its reply waits for it, never lost.
            if c.isReady { c.push(text, kept: false) } else if local, c.id == window { c.replyOnceDrawn(text) }
        }
    }
    private func stop(_ lib: Library) {
        generation += 1
        busy = nil
        work?.cancel()
        work = nil
        expiry?.cancel()
        expiry = nil
        iconWork?.cancel()
        iconWork = nil
        panel?.cancel(nil)
        panel = nil
        grant?.stopAccessingSecurityScopedResource()
        grant = nil
        files = nil
        embedded.removeAll()
        lib.bring("import.stop")
        owner = nil
    }

    private func sourceFolder(_ s: JSONObject) -> URL {
        libraryFolder.appendingPathComponent(s["folder"] as? String ?? "", isDirectory: true)
    }

    private var systemDefault: String? {
        guard let address = URL(string: "https://example.invalid/"),
              let app = NSWorkspace.shared.urlForApplication(toOpen: address) else { return nil }
        return Bundle(url: app)?.bundleIdentifier
    }

    private func preferred(_ shell: Shell, _ from: String? = nil) -> String {
        if let from, let b = Browsers.named(from), NSWorkspace.shared.urlForApplication(withBundleIdentifier: b.bundle) != nil { return from }
        if let bundle = systemDefault, let b = Browsers.all.first(where: { $0.bundles.contains(bundle) }),
           shell.everLinked(b.id) { return b.id }
        return "safari"
    }

    private func sources(_ shell: Shell, _ window: Int?) {
        let catalog = shell.library.bring("catalog")
        let system = systemDefault
        var rows = [JSONObject](), others = [JSONObject](), first = 0
        for source in catalog["rows"] as? [JSONObject] ?? [] {
            guard var row = source["row"] as? JSONObject, let id = row["id"] as? String,
                  let bundles = source["bundles"] as? [String] else { continue }
            let url = bundles.lazy.compactMap { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) }.first
            // A past installation of a sidebar browser can leave just the folder. Its contents stay closed.
            guard url != nil || (source["left"] as? Bool == true && source["guarded"] as? Bool != true &&
                  FileManager.default.fileExists(atPath: sourceFolder(source).path)) else {
                // Not here: the page still shows it, so a person sees that theirs is one Margin knows.
                others.append(["id": id, "name": row["name"] ?? id])
                continue
            }
            if let url {
                if images[id] == nil, let data = AppCatalog.renderIcon(path: url.path, pixels: 256) {
                    images[id] = "data:image/png;base64," + data.base64EncodedString()
                }
                row["icon"] = images[id]
            }
            row["installed"] = url != nil
            row["linked"] = shell.everLinked(id)
            if row["brings"] as? String == "sidebar" { rows.append(row); first += 1 }
            else if let system, bundles.contains(system) { rows.insert(row, at: first) }
            else { rows.append(row) }
        }
        var answer: JSONObject = ["type": "import", "step": "sources", "rows": rows, "others": others, "busy": busy != nil,
            "mark": shell.library.startMark, "opensIn": preferred(shell), "older": ProcessInfo.processInfo.operatingSystemVersion.majorVersion < 27]
        answer["reading"] = busy
        answer["just"] = just
        answer["login"] = login?()
        tell(shell, answer, window)
    }

    func perform(_ shell: Shell, _ name: String, _ arg: JSONObject, _ window: Int?) {
        guard !shell.options.harness else { return }
        let lib = shell.library, id = arg["from"] as? String ?? ""
        let fail = { (why: String) in self.tell(shell, ["type": "import", "step": "failed", "from": id, "why": why], window) }
        if name == "import.sources" { return sources(shell, window) }
        if name == "start.check" { shell.hostedSettings?.readBrowserSetup(); return }
        if name == "import.stop" || name == "start.close" {
            if name == "import.stop" || owner == nil || window == owner || window == nil { stop(lib) }
            if name == "start.close" { lib.bring("mark", ["action": name]); just = nil }
            else { tell(shell, ["type": "import", "step": "stopped"], window) }
            return
        }
        if let busy {
            tell(shell, ["type": "import", "step": "looking", "from": busy], window)
            return
        }
        if name.hasPrefix("start.") {
            switch name {
            case "start.empty":
                let browser = preferred(shell, arg["browser"] as? String)
                if lib.bring("catalog")["first"] as? Bool == true {
                    lib.perform("browser.choose", ["browser": browser])
                }
                just = [:]
            case "start.on", "start.later": just = (just ?? [:]).merging(["goneOn": true]) { _, v in v }
            case "start.login": if let on = arg["on"] as? Bool { setLogin?(on) }
            case "start.again": again?(); return
            case "start.outside": shell.openStartOutside(window); return
            case "start.ready": break
            default: return
            }
            lib.bring("mark", ["action": name])
            if name == "start.ready" { finish?() }
            shell.hostedSettings?.readBrowserSetup()
            return sources(shell, window)
        }
        if ["import.first", "import.look", "import.pick"].contains(name) {
            let first = name == "import.first" || (name == "import.pick" && arg["first"] as? Bool == true)
            let html = name == "import.pick" && arg["file"] as? Bool == true
            let catalog = lib.bring("catalog")
            if first && catalog["first"] as? Bool != true { return fail("notNew") }
            let source = (catalog["rows"] as? [JSONObject])?.first { ($0["row"] as? JSONObject)?["id"] as? String == id }
            let way = (source?["row"] as? JSONObject)?["way"] as? String
            guard source != nil || (html && id == "file") else { return fail("unknown") }
            if !html && way != "file" && way != "folder" { return fail("noBookmarks") }
            if !html && way != "folder" && source?["guarded"] as? Bool == true { return fail("blocked") }
            stop(lib)
            let serial = generation
            busy = id
            owner = window
            let target = sourceFolder(source ?? [:])
            let start = { [weak self, weak shell] (root: URL) in
                guard let self, let shell, serial == self.generation else { return }
                if root.startAccessingSecurityScopedResource() { self.grant = root }
                let files = BringFiles(root: root, source: source ?? [:], html: html)
                self.read(shell, id, files, first, window)
            }
            if name == "import.pick" || way == "folder" {
                let p = NSOpenPanel()
                p.canChooseFiles = html
                p.canChooseDirectories = !html
                p.allowsMultipleSelection = false
                p.canCreateDirectories = false
                p.resolvesAliases = false
                if html { p.allowedContentTypes = [.html] }
                else { p.directoryURL = target; p.prompt = "Allow" }
                panel = p
                p.overMargin()
                p.begin { [weak self, weak shell] response in
                    guard let self, let shell, serial == self.generation else { return }
                    self.panel = nil
                    guard response == .OK, let picked = p.url else {
                        self.stop(lib)
                        self.tell(shell, ["type": "import", "step": "stopped"], window)
                        return
                    }
                    guard html || picked.standardizedFileURL.path == target.standardizedFileURL.path else {
                        self.stop(lib)
                        self.tell(shell, ["type": "import", "step": "stopped"], window, except: window)
                        return fail("wrongFolder")
                    }
                    start(picked)
                }
            } else { start(target) }
            return
        }
        guard ["import.run", "import.more", "import.left", "import.opens", "import.undo"].contains(name) else { return }
        answer(shell, lib.bring(name, arg), window)
    }

    private func read(_ shell: Shell, _ id: String, _ files: BringFiles, _ first: Bool, _ window: Int?) {
        tell(shell, ["type": "import", "step": "looking", "from": id], window)
        let serial = generation
        let worker = Task.detached(priority: .userInitiated) { try files.read(id) }
        work = worker
        Task { [weak self, weak shell] in
            let result = await worker.result
            guard let self, let shell, serial == self.generation else { return }
            self.work = nil
            self.busy = nil
            let msg: JSONObject
            do {
                let reading = try result.get()
                if let why = reading.why { msg = ["type": "import", "step": "failed", "from": id, "why": why] }
                else {
                    self.files = files
                    self.embedded = reading.embedded
                    msg = shell.library.bring("finish", ["from": id, "first": first, "opensIn": self.preferred(shell, id)], reading: reading)
                }
            } catch {
                msg = ["type": "import", "step": "failed", "from": id, "why": (error as? BringIssue)?.rawValue ?? "broken"]
            }
            if msg["step"] as? String == "failed" {
                self.stop(shell.library)
                self.tell(shell, ["type": "import", "step": "stopped"], window, except: window)
            } else {
                self.expiry = Task { [weak self, weak shell] in
                    try? await Task.sleep(for: .seconds(600))
                    guard !Task.isCancelled, let self, let shell, self.generation == serial else { return }
                    self.stop(shell.library)
                }
            }
            self.answer(shell, msg, window)
        }
    }

    private func answer(_ shell: Shell, _ msg: JSONObject, _ window: Int?) {
        let lib = shell.library
        if msg["step"] as? String == "undone" {
            stop(lib)
            just = nil
            lib.bring("mark", ["action": "undone"])
        }
        if msg["step"] as? String == "here" {
            just = ["here": msg]
            if lib.startMark["is"] as? String == "open", let browser = msg["opensIn"] as? String, Browsers.named(browser) != nil {
                lib.perform("browser.choose", ["browser": browser])
                lib.bring("mark", ["action": "here", "from": msg["from"] as? String ?? "file"])
                shell.hostedSettings?.readBrowserSetup()
            }
            if let run = msg["run"] as? String, let files {
                let urls = lib.bring("addresses", ["run": run])["urls"] as? [String] ?? []
                let worker = Task.detached(priority: .utility) { [embedded] in files.pictures(urls, embedded: embedded) }
                iconWork?.cancel()
                iconWork = worker
                Task { [weak lib] in
                    let icons = await worker.value
                    if !worker.isCancelled, !icons.isEmpty {
                        lib?.bring("icons", icons.mapValues { ["data": "data:image/png;base64," + $0, "at": 1] as JSONObject })
                    }
                }
            }
        }
        tell(shell, msg, window)
    }
}

extension Shell {
    func everLinked(_ id: String) -> Bool {
        !linkedProfiles(id).isEmpty || (!options.harness && (UserDefaults.standard.bool(forKey: "setup.linked." + id) || profilesOf(id).hasAnswered))
    }
    func openStartOutside(_ window: Int?) {
        guard let window, let space = library.space(ofWindow: window),
              let item = library.items(space: space).first(where: { $0.value["selected"] as? Bool == true }),
              let address = item.value["url"] as? String, let url = URL(string: address),
              ["https", "http"].contains(url.scheme), let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: safariIdentifier) else { return }
        OpensOver.app(safariIdentifier) { _ = try? await NSWorkspace.shared.open([url], withApplicationAt: app, configuration: .init()) }
    }
}

extension Shell {
    // By didFinishLaunching, the login event and any URL that launched us have arrived. Until then, even
    // checking trust is deferred. Every check goes through SafariAX.trusted, including the Desktop's.
    func beginSetUp(background: Bool) {
        guard !options.harness else { return }
        guard firstStartEnabled else {
            SafariAX.deferCheck(false)
            SafariAX.askOnce()
            return
        }
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        let mark = library.bring("begin", ["background": background, "app": version])
        guard let state = mark["is"] as? String else {
            let alert = NSAlert()
            alert.messageText = "Margin couldn’t save your spaces."
            alert.informativeText = "Check that this Mac has room, then open Margin again."
            alert.runModal()
            exit(EXIT_FAILURE)
        }
        startQuietly = ["waiting", "open", "skipped"].contains(state)
        SafariAX.deferCheck((state == "open" || state == "waiting") && mark["asked"] as? Bool != true)
        if state == "before" || state == "done" { SafariAX.askOnce() }
        if state == "open", startObserver == nil {
            startObserver = library.observe { [weak self] changes in
                guard changes.contains("tabs") else { return }
                // The import and its undo move the same tab between spaces in a single change.
                DispatchQueue.main.async { [weak self] in
                    guard let self, self.library.startMark["is"] as? String == "open",
                          !self.library.items().contains(where: { ($0.value["target"] as? JSONObject)?["page"] as? String == "start" }) else { return }
                    self.bringing.perform(self, "start.close", [:], nil)
                    self.stepCard.dismiss()
                }
            }
        }
    }
}
